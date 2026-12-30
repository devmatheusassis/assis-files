"""Google Drive pela integração que já está no Home Assistant.

O acesso usa a autorização da integração "Google Drive", só para leitura do token: nada é gravado em .storage.
Ela dá acesso apenas aos arquivos criados pelo próprio Home Assistant (escopo drive.file), não ao Drive inteiro.
"""
import asyncio
import json
import os
import re
import time
from pathlib import Path

from aiohttp import ClientError, ClientTimeout

from idioma import L
from versoes import Fail

API = os.environ.get("AF_GOOGLE", "https://www.googleapis.com")
OAUTH = os.environ.get("AF_GOOGLE_TOKEN", "https://oauth2.googleapis.com/token")
CLOUD = "https://account-link.nabucasa.com/refresh_token/google_drive"
FOLDER = "application/vnd.google-apps.folder"
FIELDS = "id,name,mimeType,size,modifiedTime,properties,appProperties"
CHUNK = 8 * 1024 * 1024
LONG = ClientTimeout(total=None, sock_connect=30, sock_read=300)


class Drive:
    def __init__(self, config, http):
        self.storage, self.http, self.tokens = Path(config) / ".storage", http, {}

    def _load(self, name):
        try:
            return json.loads((self.storage / name).read_text())["data"]
        except (OSError, ValueError, KeyError):
            return {}

    def accounts(self):
        """Contas configuradas na integração Google Drive do Home Assistant."""
        return [{"id": e.get("entry_id"), "name": e.get("title") or "Google Drive"} for e in self._load("core.config_entries").get("entries", [])
                if e.get("domain") == "google_drive" and not e.get("disabled_by")]

    async def token(self, acc, renew=False):
        got = self.tokens.get(acc)
        if got and got[1] > time.time() + 120 and not renew:
            return got[0]
        entry = next((e for e in self._load("core.config_entries").get("entries", []) if e.get("entry_id") == acc and e.get("domain") == "google_drive"), None)
        if not entry:
            raise Fail(L("A integração Google Drive não está mais no Home Assistant.", "The Google Drive integration is no longer in Home Assistant."), 404)
        data = entry.get("data", {})
        tok, impl = data.get("token", {}), data.get("auth_implementation")
        if not renew and tok.get("access_token") and tok.get("expires_at", 0) > time.time() + 120:
            self.tokens[acc] = (tok["access_token"], tok["expires_at"])
            return tok["access_token"]
        body = {"refresh_token": tok.get("refresh_token")}
        if impl == "cloud":
            call = self.http.post(CLOUD, json=body)
        else:
            cred = next((c for c in reversed(self._load("application_credentials").get("items", []))
                         if c.get("domain") == "google_drive" and (c.get("auth_domain") or c.get("id")) == impl), None)
            if not cred:
                raise Fail(L("Não encontrei as credenciais da integração Google Drive.", "Couldn’t find the Google Drive integration credentials."), 502)
            call = self.http.post(OAUTH, data={**body, "grant_type": "refresh_token", "client_id": cred["client_id"], "client_secret": cred["client_secret"]})
        try:
            async with call as r:
                if r.status in (400, 401):
                    raise Fail(L("O Google não aceita mais esta autorização. Reconecte a integração Google Drive no Home Assistant.", "Google no longer accepts this authorization. Reconnect the Google Drive integration in Home Assistant."), 502)
                if r.status != 200:
                    raise Fail(L(f"O Google respondeu com erro {r.status}.", f"Google responded with error {r.status}."), 502)
                j = await r.json()
        except (ClientError, asyncio.TimeoutError) as e:
            raise Fail(L("Não foi possível falar com o Google.", "Couldn’t reach Google."), 502) from e
        self.tokens[acc] = (j["access_token"], time.time() + int(j.get("expires_in", 3000)))
        return j["access_token"]

    async def call(self, acc, method, path, ok=(200,), **kw):
        """Resposta aberta: quem chama usa "async with" ou fecha."""
        head = kw.pop("headers", {})
        for again in (False, True):
            tok = await self.token(acc, renew=again)
            try:
                r = await self.http.request(method, path if path.startswith("http") else API + path, headers={**head, "Authorization": f"Bearer {tok}"}, **kw)
            except (ClientError, asyncio.TimeoutError) as e:
                raise Fail(L("Não foi possível falar com o Google Drive.", "Couldn’t reach Google Drive."), 502) from e
            if r.status in ok:
                return r
            why = ""
            try:
                why = (await r.json(content_type=None))["error"]["message"]
            except (ValueError, KeyError, TypeError, ClientError):
                pass
            r.release()
            if r.status == 401 and not again:
                continue
            if r.status == 404:
                raise Fail(L("Não encontrei este item no Google Drive.", "Couldn’t find this item in Google Drive."), 404)
            if "storage quota" in why.lower():
                raise Fail(L("O Google Drive está sem espaço.", "Google Drive is out of space."), 507)
            raise Fail(L(f"O Google Drive recusou: {why or r.status}", f"Google Drive refused: {why or r.status}"), 502)

    async def json(self, acc, method, path, **kw):
        async with await self.call(acc, method, path, **kw) as r:
            return await r.json()

    @staticmethod
    def fid(v):
        if not isinstance(v, str) or not re.fullmatch(r"[\w-]{1,200}", v):
            raise Fail(L("Item do Drive inválido.", "Invalid Drive item."))
        return v

    async def query(self, acc, q):
        out, page = [], None
        while True:
            j = await self.json(acc, "GET", "/drive/v3/files", params={"q": q, "fields": f"nextPageToken,files({FIELDS})", "orderBy": "folder,name", "pageSize": "500",
                                                                       **({"pageToken": page} if page else {})})
            out += j.get("files", [])
            page = j.get("nextPageToken")
            if not page or len(out) >= 5000:
                return out

    async def list(self, acc, folder=None):
        items = await self.query(acc, f"'{self.fid(folder or 'root')}' in parents and trashed=false")
        return [{"id": f["id"], "name": f["name"], "dir": f["mimeType"] == FOLDER, "size": int(f.get("size", 0)), "time": f.get("modifiedTime"),
                 "ha": bool((f.get("properties") or {}).get("home_assistant")), "mine": (f.get("appProperties") or {}).get("assis_files") == "root",
                 "native": f["mimeType"].startswith("application/vnd.google-apps.") and f["mimeType"] != FOLDER} for f in items]

    async def quota(self, acc):
        q = (await self.json(acc, "GET", "/drive/v3/about", params={"fields": "storageQuota"}))["storageQuota"]
        return {"used": int(q.get("usage", 0)), "total": int(q["limit"]) if q.get("limit") else None}

    async def mkdir(self, acc, name, parent=None, props=None):
        return (await self.json(acc, "POST", "/drive/v3/files", params={"fields": "id"},
                                json={"name": name, "mimeType": FOLDER, "parents": [self.fid(parent or "root")], **({"appProperties": props} if props else {})}))["id"]

    async def home(self, acc):
        """Pasta "Assis Files", para onde vão os envios feitos fora de uma pasta."""
        got = await self.query(acc, "appProperties has { key='assis_files' and value='root' } and trashed=false")
        return got[0]["id"] if got else await self.mkdir(acc, "Assis Files", None, {"assis_files": "root"})

    async def trash(self, acc, fid):
        f = await self.json(acc, "GET", f"/drive/v3/files/{self.fid(fid)}", params={"fields": "id,name,properties"})
        if (f.get("properties") or {}).get("home_assistant"):
            raise Fail(L("Este item é dos backups do Home Assistant. Apague pela tela de backups dele.", "This item belongs to the Home Assistant backups. Delete it from its backups page."))
        await self.json(acc, "PATCH", f"/drive/v3/files/{f['id']}", params={"fields": "id"}, json={"trashed": True})
        return f["name"]

    async def upload(self, acc, path, name, parent, job):
        size = os.path.getsize(path)
        async with await self.call(acc, "POST", "/upload/drive/v3/files", params={"uploadType": "resumable", "fields": "id"}, json={"name": name, "parents": [self.fid(parent)]},
                                   headers={"X-Upload-Content-Length": str(size)}) as r:
            where = r.headers["Location"]
        pos, fails = 0, 0
        with open(path, "rb") as f:
            while True:
                job.step(pos, size)
                f.seek(pos)
                data = await asyncio.to_thread(f.read, min(CHUNK, size - pos))
                if len(data) < min(CHUNK, size - pos):
                    raise Fail(L("O arquivo mudou durante o envio. Tente de novo.", "The file changed during the upload. Try again."))
                span = f"bytes {pos}-{pos + len(data) - 1}/{size}" if size else "bytes */0"
                try:
                    async with self.http.put(where, data=data, headers={"Content-Range": span}, timeout=LONG) as r:
                        if r.status in (200, 201):
                            job.step(size, size)
                            return
                        if r.status == 308:
                            m = re.search(r"-(\d+)$", r.headers.get("Range", ""))
                            pos, fails = int(m[1]) + 1 if m else 0, 0
                            continue
                        if r.status < 500 and r.status != 429:
                            raise Fail(L("O Google Drive recusou o envio. Confira o espaço livre na conta.", "Google Drive refused the upload. Check the free space in the account."), 502)
                except (ClientError, asyncio.TimeoutError):
                    pass
                fails += 1
                if fails > 5:
                    raise Fail(L("A conexão com o Google Drive caiu várias vezes.", "The connection to Google Drive dropped several times."), 502)
                await asyncio.sleep(2 ** fails)
                # pergunta até onde chegou, para continuar dali
                try:
                    async with self.http.put(where, headers={"Content-Range": f"bytes */{size}"}, timeout=LONG) as r:
                        if r.status in (200, 201):
                            return
                        m = re.search(r"-(\d+)$", r.headers.get("Range", ""))
                        pos = int(m[1]) + 1 if m else 0
                except (ClientError, asyncio.TimeoutError):
                    pass

    async def meta(self, acc, fid):
        return await self.json(acc, "GET", f"/drive/v3/files/{self.fid(fid)}", params={"fields": "id,name,mimeType,size"})

    async def download(self, acc, meta, dest, job):
        size = int(meta.get("size", 0))
        try:
            async with await self.call(acc, "GET", f"/drive/v3/files/{meta['id']}", params={"alt": "media"}, timeout=LONG) as r:
                with open(dest, "xb") as f:
                    pos = 0
                    async for data in r.content.iter_chunked(1024 * 1024):
                        await asyncio.to_thread(f.write, data)
                        pos += len(data)
                        job.step(pos, size)
        except (ClientError, asyncio.TimeoutError) as e:
            raise Fail(L("A conexão com o Google Drive caiu no meio do caminho.", "The connection to Google Drive dropped midway."), 502) from e
        if size and pos != size:
            raise Fail(L("O arquivo veio incompleto do Google Drive.", "The file arrived incomplete from Google Drive."), 502)
