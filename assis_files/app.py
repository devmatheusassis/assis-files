"""Assis Files: gerenciador de arquivos e editor para o Home Assistant."""
import asyncio
import base64
import contextlib
import errno
import fnmatch
import json
import logging
import os
import re
import secrets
import shutil
import tarfile
import threading
import time
import zipfile
from pathlib import Path
from urllib.parse import quote

from aiohttp import ClientError, ClientSession, ClientTimeout, UnixConnector, web

import idioma
import tipos
from drive import Drive
from idioma import L, shown
from versoes import TEMP, Fail, Git, Store

HERE = Path(__file__).parent
DATA = Path(os.environ.get("AF_DATA", "/data"))
DEV = os.environ.get("AF_DEV") == "1"
BASE = Path(os.environ.get("AF_BASE", "/"))
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
SUPERVISOR = os.environ.get("AF_SUPERVISOR", "http://supervisor")
SOCKET = "" if "AF_SUPERVISOR" in os.environ else os.environ.get("SUPERVISOR_SOCKET", "")
VERSION = re.search(r'version: "(.+?)"', (HERE / "config.yaml").read_text())[1]
EDIT_MAX = 5_000_000    # acima disso o editor mostra só o fim do arquivo
TAIL = 300_000
CHUNK = 1024 * 1024
UPLOAD_CHUNK = 8 * CHUNK
log = logging.getLogger("assis_files")

# nome e explicação de cada pasta, em português e em inglês
NAMES = {"homeassistant": (("Configuração", "Configuration"), ("Arquivos do Home Assistant", "Home Assistant files")),
         "addons": (("Apps locais", "Local apps"), ("Apps criados por você", "Apps created by you")),
         "addon_configs": (("Dados dos apps", "App data"), ("Configuração de cada app", "Configuration of each app")),
         "share": (("Compartilhada", "Shared"), ("Pasta comum entre os apps", "Folder shared between apps")),
         "media": (("Mídia", "Media"), ("Fotos, músicas e vídeos", "Photos, music and videos")),
         "backup": (("Backups", "Backups"), ("Cópias de segurança do sistema", "System backups")),
         "ssl": (("Certificados", "Certificates"), ("Chaves e certificados", "Keys and certificates"))}
ROOTS = {n: (BASE / n) for n in NAMES if (BASE / n).is_dir()}
PROTECT = True   # proteção contra acesso total: só a pasta do Home Assistant fica acessível. Muda em Ajustes.
MAIN = "homeassistant"
SAVING = threading.Lock()


# ---------- proteção ----------
def roots():
    return {n: p for n, p in ROOTS.items() if not PROTECT or n == MAIN}


def reach(full):
    """O caminho real está dentro de uma pasta acessível agora."""
    return any(full == r or r in full.parents for r in (p.resolve() for p in roots().values()))


def seen(vpath):
    return vpath.partition("/")[0] in roots()


# o que o Home Assistant precisa para iniciar, fora o que a configuração inclui
VITAL = {f"{MAIN}/{n}" for n in ("configuration.yaml", "secrets.yaml", "automations.yaml", "scripts.yaml", "scenes.yaml", "custom_components", ".storage", ".cloud",
                                 ".HA_VERSION", ".ha_run.lock", ".uuid", "home-assistant_v2.db", "home-assistant_v2.db-wal", "home-assistant_v2.db-shm")}
INCLUDE = re.compile(r"""!include(\w*)[ \t]+["']?([^"'#\n]+)""")


def vital():
    """Caminhos necessários: a lista acima e os arquivos e pastas incluídos a partir do configuration.yaml."""
    top, out, todo = ROOTS[MAIN].resolve(), set(VITAL), ["configuration.yaml"]
    read_ = set()
    while todo and len(read_) < 300:
        rel = todo.pop()
        if rel in read_:
            continue
        read_.add(rel)
        try:
            if (top / rel).stat().st_size > EDIT_MAX:
                continue
            text = (top / rel).read_text("utf-8", "replace")
        except OSError:
            continue
        for line in text.split("\n"):
            for kind, target in () if line.lstrip().startswith("#") else INCLUDE.findall(line):
                target = target.strip()
                for pre in ("/config/", "/homeassistant/"):
                    target = "/" + target[len(pre):] if target.startswith(pre) else target
                sub = os.path.normpath(target.lstrip("/") if target.startswith("/") else os.path.join(os.path.dirname(rel), target))
                if sub == "." or sub.startswith("..") or not (top / sub).exists():
                    continue
                out.add(f"{MAIN}/{sub}")
                if not kind:
                    todo.append(sub)
    return out


def needed(p, must):
    """O item é necessário, fica dentro dos dados internos ou é uma pasta que guarda algo necessário."""
    try:
        v = f"{MAIN}/{p.relative_to(ROOTS[MAIN].resolve())}"
    except ValueError:
        return False
    return v in must or v.startswith((f"{MAIN}/.storage/", f"{MAIN}/.cloud/")) or any(m.startswith(v + "/") for m in must)


def spare(ps, act=("excluído", "deleted")):
    """Com a proteção ligada, recusa excluir, mover ou renomear o que o Home Assistant precisa."""
    if not PROTECT or MAIN not in ROOTS:
        return
    must = vital()
    bad = [p.name for p in ps if needed(p, must)]
    if bad:
        n = ", ".join(f"“{x}”" for x in bad[:5]) + ("…" if len(bad) > 5 else "")
        raise Fail(L(f"{n}: o Home Assistant precisa disto para funcionar. Não pode ser {act[0]} porque a proteção contra acesso total está ligada.",
                     f"{n}: Home Assistant needs this to work. It can’t be {act[1]} because full access protection is on."), 403, need="protected")


# ---------- caminhos ----------
def norm(v):
    """Caminho como a tela mostra: "homeassistant/pasta/arquivo"."""
    if not isinstance(v, str) or "\0" in v:
        raise Fail(L("Caminho inválido.", "Invalid path."))
    parts = [p for p in v.split("/") if p not in ("", ".")]
    if not parts or ".." in parts or parts[0] not in ROOTS:
        raise Fail(L("Esta pasta não existe ou está fora do alcance do Assis Files.", "This folder doesn’t exist or is out of reach for Assis Files."), 404)
    if not seen(parts[0]):
        raise Fail(L(f"A proteção contra acesso total está ligada: só a pasta {MAIN} fica acessível. Para mudar, abra Ajustes.",
                     f"Full access protection is on: only the {MAIN} folder is accessible. To change this, open Settings."), 403, need="protected")
    return "/".join(parts)


def real(v, follow=True, exist=True):
    """Caminho no disco, sempre dentro das pastas liberadas, mesmo passando por links."""
    root, _, rest = norm(v).partition("/")
    p = ROOTS[root] / rest if rest else ROOTS[root]
    full = p.resolve() if follow or not rest else p.parent.resolve() / p.name
    if not reach(full):
        raise Fail(L("Este link aponta para fora das pastas liberadas.", "This link points outside the allowed folders."), 403)
    if exist and not os.path.lexists(full):
        raise Fail(L("Não encontrei este item. Ele pode ter sido movido ou apagado.", "Couldn’t find this item. It may have been moved or deleted."), 404)
    return full


def item(v, exist=True):
    """Item que pode ser mudado: as pastas principais ficam de fora, e um link é tratado como link."""
    if "/" not in norm(v):
        raise Fail(L("As pastas principais não podem ser alteradas.", "The main folders can’t be changed."), 403)
    return real(v, follow=False, exist=exist)


def folder(v):
    p = real(v)
    if not p.is_dir():
        raise Fail(L("O destino não é uma pasta.", "The destination isn’t a folder."))
    return p


def good_name(n):
    n = n.strip() if isinstance(n, str) else ""
    if not n or n in (".", "..") or "/" in n or "\0" in n or n.startswith(TEMP) or len(n.encode("utf-8", "replace")) > 250 or any(ord(c) < 32 for c in n):
        raise Fail(L("Nome inválido. Não use barra (/) nem nomes muito longos.", "Invalid name. Don’t use a slash (/) or very long names."))
    return n


def paths_of(d):
    ps = d.get("paths")
    if not isinstance(ps, list) or not ps or len(ps) > 5000:
        raise Fail(L("Escolha pelo menos um item.", "Choose at least one item."))
    ps = sorted({norm(p) for p in ps})
    return [p for p in ps if not any(p.startswith(o + "/") for o in ps)]


is_dir = lambda p: p.is_dir() and not p.is_symlink()
etag = lambda st: f"{st.st_mtime_ns:x}-{st.st_size:x}"


def walk(p, job=None):
    """Percorre sem seguir links: (caminho, stat)."""
    todo = [Path(p)]
    while todo:
        x = todo.pop()
        try:
            st = x.lstat()
        except OSError:
            continue
        if job:
            job.check()
        yield x, st
        if is_dir(x):
            with contextlib.suppress(OSError):
                todo += x.iterdir()


def size_of(p, job=None):
    return sum(st.st_size for x, st in walk(p, job) if not is_dir(x))


def free_name(d, name):
    p = d / name
    if not os.path.lexists(p):
        return p
    stem, dot, ext = name.partition(".") if name[0] != "." else (name, "", "")
    n = 2
    while os.path.lexists(p := d / f"{stem} ({n}){dot}{ext}"):
        n += 1
    return p


# ---------- tarefas demoradas ----------
class Stopped(Exception):
    pass


class Job:
    """Trabalho que pode durar mais que um pedido: a tela acompanha e pode cancelar."""
    def __init__(self, label):
        self.id, self.label, self.pos, self.total, self.stop, self.task, self.ended = secrets.token_hex(8), label, 0, 0, False, None, 0

    def check(self):
        if self.stop:
            raise Stopped

    def step(self, pos, total=None):
        self.pos = pos
        self.total = self.total if total is None else total
        self.check()

    def add(self, n):
        self.step(self.pos + n)

    def info(self):
        return {"job": self.id, "label": self.label, "pos": self.pos, "total": self.total}


async def run(q, label, fn):
    job = Job(label)

    async def go():
        try:
            return await (fn(job) if asyncio.iscoroutinefunction(fn) else asyncio.to_thread(fn, job))
        except Stopped:
            raise Fail(L("Cancelado.", "Cancelled."), 409, need="cancelled") from None
        finally:
            job.ended = time.time()
    job.task = asyncio.create_task(go())
    done, _ = await asyncio.wait({job.task}, timeout=1.2)
    if done:
        return web.json_response(job.task.result() or {})
    q.app["jobs"][job.id] = job
    return web.json_response(job.info())


# ---------- copiar, mover, compactar ----------
def copy_file(src, dst, job):
    with open(src, "rb") as a, open(dst, "xb") as b:
        while data := a.read(CHUNK):
            b.write(data)
            job.add(len(data))
    with contextlib.suppress(OSError):
        shutil.copystat(src, dst)


def copy_any(src, dst, job):
    if src.is_symlink():
        os.symlink(os.readlink(src), dst)
    elif src.is_dir():
        dst.mkdir()
        for x in list(src.iterdir()):
            if not x.name.startswith(TEMP):
                copy_any(x, dst / x.name, job)
        with contextlib.suppress(OSError):
            shutil.copystat(src, dst)
    elif src.is_file():
        copy_file(src, dst, job)


def need_space(d, size):
    free = shutil.disk_usage(d).free
    if free < size + 50_000_000:
        raise Fail(L(f"Falta espaço no disco: precisa de {size // 1_000_000 + 1} MB e há {free // 1_000_000} MB livres.", f"Not enough disk space: {size // 1_000_000 + 1} MB needed, {free // 1_000_000} MB free."), 507)


def conflict(d, names, mode):
    if mode not in ("ask", "keep", "replace"):
        raise Fail(L("Pedido inválido.", "Invalid request."))
    if mode == "ask" and (dup := [n for n in names if os.path.lexists(d / n)]):
        raise Fail(L(f"“{dup[0]}” já existe nesta pasta.", f"“{dup[0]}” already exists in this folder.") if len(dup) == 1 else L(f"{len(dup)} itens já existem nesta pasta.", f"{len(dup)} items already exist in this folder."), 409, need="conflict", names=dup[:50])


def put_away(store, vpath, p, user):
    """Antes de substituir um item, guarda o que estava lá. Uma pasta sempre vai para a lixeira."""
    if not os.path.lexists(p):
        return
    if is_dir(p):
        spare([p], ("substituído", "replaced"))
    if p.is_symlink() or is_dir(p) or not store.keep(vpath, p, user, "substituído"):
        store.discard(vpath, p, 0 if p.is_symlink() else size_of(p), user)


def settle(store, tmp, vdir, d, name, mode, user):
    """Põe o item provisório no lugar definitivo. Devolve o caminho final."""
    if mode == "replace":
        dst = d / name
        put_away(store, f"{vdir}/{name}", dst, user)
    else:
        dst = free_name(d, name)
    os.rename(tmp, dst)
    return f"{vdir}/{dst.name}"


def transfer(store, d, user, job):
    vdir, dest, move, mode = norm(d.get("dest")), folder(d.get("dest")), bool(d.get("move")), d.get("mode", "ask")
    items = [(v, item(v)) for v in paths_of(d)]
    for v, p in items:
        if is_dir(p) and (dest == p or p in dest.parents):
            raise Fail(L(f"Não dá para colocar “{p.name}” dentro dela mesma.", f"“{p.name}” can’t be placed inside itself."))
    if move:
        items = [(v, p) for v, p in items if p.parent != dest]
        spare([p for _, p in items], ("movido", "moved"))
    elif all(p.parent == dest for _, p in items):
        mode = "keep"
    conflict(dest, [p.name for _, p in items], mode)
    out = []
    todo = []
    for v, p in items:
        if move and p.parent.stat().st_dev == dest.stat().st_dev:
            if mode == "replace":
                put_away(store, f"{vdir}/{p.name}", dest / p.name, user)
            dst = dest / p.name if mode == "replace" else free_name(dest, p.name)
            try:
                os.rename(p, dst)
            except OSError as e:
                if e.errno != errno.EXDEV:  # pastas do HAOS são montagens separadas do mesmo disco
                    raise
                todo.append((v, p))
                continue
            store.moved(v, f"{vdir}/{dst.name}")
            out.append(f"{vdir}/{dst.name}")
        else:
            todo.append((v, p))
    job.total = sum(size_of(p, job) for _, p in todo)
    if todo:
        need_space(dest, job.total)
    for v, p in todo:
        with store.temp(dest) as tmp:
            copy_any(p, tmp, job)
            new = settle(store, tmp, vdir, dest, p.name, mode, user)
        if move:
            store.moved(v, new)
            shutil.rmtree(p) if is_dir(p) else p.unlink()
        out.append(new)
    store.note(user, "moveu" if move else "copiou", f"{', '.join(p.name for _, p in items[:3])}{'…' if len(items) > 3 else ''} → {vdir}")
    return {"paths": out}


def zip_into(f, items, job):
    with zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED, compresslevel=5, strict_timestamps=False) as z:
        for base in items:
            for x, _ in walk(base, job):
                name = str(x.relative_to(base.parent))
                if x.is_symlink() and not real_inside(x):
                    continue
                if is_dir(x):
                    z.writestr(zipfile.ZipInfo(name + "/", time.localtime(max(x.stat().st_mtime, 315619200))[:6]), "")
                elif x.is_file():
                    with open(x, "rb") as src, z.open(zipfile.ZipInfo.from_file(x, name, strict_timestamps=False), "w", force_zip64=True) as dst:
                        while data := src.read(CHUNK):
                            dst.write(data)
                            job.add(len(data))


def real_inside(p):
    try:
        full = p.resolve()
    except (OSError, RuntimeError):
        return False
    return full.is_file() and reach(full)


def unpack(store, d, user, job):
    vpath, src = norm(d.get("path")), real(d.get("path"))
    vdir, dest, n = vpath.rpartition("/")[0], real(vpath.rpartition("/")[0]), src.name.lower()
    ext = next((e for e in sorted(tipos.PACKS, key=len, reverse=True) if n.endswith(e)), None)
    if not ext:
        raise Fail(L("Este formato não pode ser extraído aqui.", "This format can’t be extracted here."))
    with store.temp(dest) as tmp:
        tmp.mkdir()
        try:
            if ext == ".zip":
                with zipfile.ZipFile(src) as z:
                    infos = z.infolist()
                    job.total = sum(i.file_size for i in infos)
                    need_space(dest, job.total)
                    for i in infos:
                        out = (tmp / i.filename).resolve()
                        if tmp.resolve() not in (out, *out.parents):
                            raise Fail(L("O pacote tem caminhos que saem da pasta. Nada foi extraído.", "The archive has paths that leave the folder. Nothing was extracted."))
                        if i.is_dir():
                            out.mkdir(parents=True, exist_ok=True)
                            continue
                        if i.flag_bits & 1:
                            raise Fail(L("Este pacote tem senha. Extraia no computador.", "This archive has a password. Extract it on a computer."))
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with z.open(i) as a, open(out, "wb") as b:
                            left = i.file_size
                            while data := a.read(CHUNK):
                                left -= len(data)
                                if left < 0:
                                    raise Fail(L("O pacote está corrompido. Nada foi extraído.", "The archive is corrupted. Nothing was extracted."))
                                b.write(data)
                                job.add(len(data))
            else:
                with tarfile.open(src) as t:
                    for m in t:
                        if m.isfile():
                            need_space(dest, m.size)
                        try:
                            t.extract(m, tmp, filter="data")
                        except tarfile.FilterError as e:
                            raise Fail(L("O pacote tem caminhos ou links que saem da pasta. Nada foi extraído.", "The archive has paths or links that leave the folder. Nothing was extracted.")) from e
                        job.add(m.size)
        except (zipfile.BadZipFile, tarfile.TarError, EOFError, NotImplementedError, zipfile.zlib.error) as e:
            raise Fail(L("O pacote está corrompido ou usa um formato sem suporte. Nada foi extraído.", "The archive is corrupted or uses an unsupported format. Nothing was extracted.")) from e
        new = settle(store, tmp, vdir, dest, src.name[:-len(ext)] or "extraído", "keep", user)
        os.chmod(real(new), 0o755)
    store.note(user, "extraiu", vpath)
    return {"path": new}


# ---------- ler e salvar ----------
def entry(vdir, x):
    st = x.lstat()
    link = x.is_symlink()
    if link:
        try:
            st = x.stat()
        except OSError:
            pass
    d = x.is_dir()
    v = f"{vdir}/{x.name}"
    w = tipos.warn(v, d)
    return {"name": x.name, "dir": d, "size": 0 if d else st.st_size, "time": st.st_mtime, "cat": tipos.cat(x.name, d), **({"link": True} if link else {}),
            **({"level": w["level"], "label": w["label"], "msg": w["msg"]} if w else {})}


def listing(v):
    p, v = folder(v), norm(v)
    out, must = [], vital() if PROTECT and MAIN in ROOTS else ()
    for x in p.iterdir():
        if not x.name.startswith(TEMP):
            with contextlib.suppress(OSError):
                out.append({**entry(v, x), **({"vital": True} if must and needed(p / x.name, must) else {})})
    return {"path": v, "items": out}


def about(v, p):
    st = p.stat()
    w = tipos.warn(v)
    return {"path": v, "name": v.rpartition("/")[2], "size": st.st_size, "time": st.st_mtime, "etag": etag(st), "cat": tipos.cat(p.name), "warn": w}


def read(d):
    v = norm(d.get("path"))
    p = real(v)
    if p.is_dir():
        raise Fail(L("Isto é uma pasta.", "This is a folder."))
    if not p.is_file():
        raise Fail(L("Este item não é um arquivo comum e não pode ser aberto.", "This item isn’t a regular file and can’t be opened."))
    out = about(v, p)
    big = out["size"] > EDIT_MAX
    if out["cat"] in ("imagem", "audio", "video", "pdf") and not d.get("text"):
        return {**out, "view": out["cat"]}
    with open(p, "rb") as f:
        if big:
            head = f.read(8192)
            if tipos.decode(head[:8000].rsplit(b"\n", 1)[0]) is None:
                return {**out, "view": "binario"}
            f.seek(-TAIL, os.SEEK_END)
            text = f.read().split(b"\n", 1)[-1].decode("utf-8", "replace")
            return {**out, "view": "fim", "text": text, "enc": "utf-8", "eol": "lf"}
        got = tipos.decode(f.read())
    if got is None:
        return {**out, "view": "binario"}
    text, enc = got
    return {**out, "view": "texto", "text": text, "enc": enc, "eol": tipos.eol(text)}


def write(store, p, raw):
    """Grava num arquivo ao lado e troca de uma vez: uma queda de energia não deixa o arquivo pela metade."""
    with store.temp(p.parent) as tmp:
        old = p.stat() if p.exists() else None
        with open(tmp, "xb") as f:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        if old:
            os.chmod(tmp, old.st_mode & 0o7777)
            with contextlib.suppress(OSError):
                os.chown(tmp, old.st_uid, old.st_gid)
        os.replace(tmp, p)


def save(store, d, user):
    v = norm(d.get("path"))
    p, text = real(v, exist=False), d.get("text")
    if "/" not in v or p.is_dir() or not isinstance(text, str):
        raise Fail(L("Pedido inválido.", "Invalid request."))
    if not p.parent.is_dir():
        raise Fail(L("A pasta deste arquivo não existe mais.", "This file’s folder no longer exists."), 404)
    enc = d.get("enc") if d.get("enc") in ("utf-8", "utf-8-sig", "utf-16", "latin-1") else "utf-8"
    text = text.replace("\r\n", "\n")
    problems = tipos.check(v, text)
    bad = next((x for x in problems if x["sev"] == "error"), None)
    if bad and not d.get("unchecked"):
        raise Fail(L(f"Linha {bad['line']}: {bad['msg']}", f"Line {bad['line']}: {bad['msg']}"), 409, need="invalid", line=bad["line"], col=bad["col"])
    if d.get("eol") == "crlf":
        text = text.replace("\n", "\r\n")
    try:
        raw = text.encode(enc)
    except UnicodeEncodeError as e:
        raise Fail(L("Há caracteres que a codificação antiga deste arquivo não aceita.", "Some characters aren’t supported by this file’s old encoding."), 409, need="utf8") from e
    with SAVING:
        exists = p.is_file()
        if not d.get("force"):
            if exists and etag(p.stat()) != d.get("etag"):
                raise Fail(L("Este arquivo mudou no disco depois que você abriu.", "This file changed on disk after you opened it.") if d.get("etag") else L("Já existe um arquivo com este nome.", "A file with this name already exists."), 409, need="changed")
            if not exists and d.get("etag"):
                raise Fail(L("Este arquivo foi apagado ou movido depois que você abriu.", "This file was deleted or moved after you opened it."), 409, need="gone")
        kept = False
        if exists and d.get("backup", store.settings["backup"]):
            try:
                kept = store.keep(v, p, user, "antes de salvar")
                if store.settings["side"]:
                    copy_file(p, free_name(p.parent, f"{p.name}.{time.strftime('%Y%m%d-%H%M%S')}.bak"), Job(""))
            except OSError as e:
                raise Fail(L("Não foi possível guardar o backup, então nada foi salvo. Confira o espaço no disco.", "The backup couldn’t be made, so nothing was saved. Check the disk space."), 507) from e
        write(store, p, raw)
        store.note(user, "editou" if exists else "criou", v)
        return {**about(v, p), "kept": kept, "problems": problems}


def restore_text(store, v, raw, user, why):
    p = real(v, exist=False)
    if p.is_dir():
        raise Fail(L("Há uma pasta com este nome.", "There is a folder with this name."))
    p.parent.mkdir(parents=True, exist_ok=True)
    with SAVING:
        store.keep(v, p, user, "antes de restaurar")
        write(store, p, raw)
    store.note(user, why, v)
    return about(v, p)


def search(d, job):
    top, v, text = real(d.get("path")), norm(d.get("path")), str(d.get("q") or "")[:200]
    if not text.strip():
        raise Fail(L("Digite o que procurar.", "Type what to search for."))
    case, hidden = bool(d.get("case")), bool(d.get("hidden"))
    fold = (lambda s: s) if case else str.lower
    want, start = fold(text), time.time()
    glob = any(c in text for c in "*?")
    out, hits, partial = [], 0, False
    todo = [(top, v)]
    while todo:
        p, vp = todo.pop()
        job.check()
        if time.time() - start > 60 or len(out) >= 300 or hits >= 2000:
            partial = True
            break
        try:
            kids = sorted(p.iterdir(), key=lambda x: x.name.lower(), reverse=True)
        except OSError:
            continue
        dirs = []
        for x in reversed(kids):
            if (x.name[0] == "." and not hidden) or x.name in ("__pycache__", "node_modules", ".git") or x.name.startswith(TEMP):
                continue
            vx, isd = f"{vp}/{x.name}", is_dir(x)
            if isd:
                dirs.append((x, vx))
            if d.get("content"):
                if isd or tipos.cat(x.name) in ("imagem", "audio", "video", "pdf", "pacote", "banco"):
                    continue
                try:
                    if not x.is_file() or x.stat().st_size > EDIT_MAX or (x.is_symlink() and not real_inside(x)):
                        continue
                    got = tipos.decode(x.read_bytes())
                except OSError:
                    continue
                if not got or want not in fold(got[0]):
                    continue
                lines = []
                for i, ln in enumerate(got[0].split("\n"), 1):
                    at = fold(ln).find(want)
                    if at >= 0:
                        hits += 1
                        if len(lines) < 20:
                            cut = max(0, at - 40)
                            lines.append({"n": i, "col": at + 1, "text": ("…" if cut else "") + ln[cut:cut + 200].strip("\r")})
                if lines:
                    out.append({"path": vx, "cat": tipos.cat(x.name), "lines": lines})
            elif fnmatch.fnmatchcase(fold(x.name), want) if glob else want in fold(x.name):
                with contextlib.suppress(OSError):
                    out.append({"path": vx, **entry(vp, x)})
        todo += reversed(dirs)
    return {"items": out, "hits": hits, "partial": partial}


# ---------- API ----------
r = web.RouteTableDef()


def who(q):
    n = q.headers.get("X-Remote-User-Display-Name") or q.headers.get("X-Remote-User-Name") or ""
    return n.encode("utf-8", "surrogateescape").decode("utf-8", "replace")[:80]


def api(path):
    """Rota POST que recebe JSON: os caminhos nunca vão no endereço, que o Supervisor filtra."""
    def deco(fn):
        async def handler(q):
            d = await q.json()
            if not isinstance(d, dict):
                raise Fail(L("Pedido inválido.", "Invalid request."))
            out = await fn(q, d, q.app["store"])
            return out if isinstance(out, web.StreamResponse) else web.json_response(out or {})
        r.post("/api/" + path)(handler)
        return fn
    return deco


@api("state")
async def state(q, d, s):
    return {"version": VERSION, "settings": s.settings, "favs": [f for f in s.d["favs"] if seen(f)], "roots": [{"path": n, "name": L(*NAMES[n][0]), "note": L(*NAMES[n][1])} for n in roots()],
            "closed": [n for n in ROOTS if not seen(n)],
            "drive": bool(q.app["drive"].accounts()), "user": who(q), "packs": tipos.PACKS, "chunk": UPLOAD_CHUNK}


@api("job")
async def job_state(q, d, s):
    j = q.app["jobs"].get(d.get("id"))
    if not j:
        raise Fail(L("Esta tarefa não existe mais.", "This task no longer exists."), 404)
    if d.get("stop"):
        j.stop = True
    await asyncio.wait({j.task}, timeout=0.8)
    if not j.task.done():
        return j.info()
    q.app["jobs"].pop(j.id, None)
    return j.task.result()


@api("list")
async def list_dir(q, d, s):
    return await asyncio.to_thread(listing, d.get("path"))


@api("info")
async def info(q, d, s):
    ps = [(p, real(p, follow=False)) for p in paths_of(d)]

    def go(job):
        size = files = dirs = 0
        for _, p in ps:
            for x, st in walk(p, job):
                if is_dir(x):
                    dirs += 1
                else:
                    size, files = size + st.st_size, files + 1
        out = {"size": size, "files": files, "dirs": dirs}
        if len(ps) == 1:
            v, p = ps[0]
            st = p.lstat()
            out.update(path=v, time=st.st_mtime, mode=oct(st.st_mode & 0o7777)[2:], dir=is_dir(p), warn=tipos.warn(v, is_dir(p)), link=os.readlink(p) if p.is_symlink() else None,
                       versions=len(s.versions(v)))
        return out
    return await run(q, L("Calculando o tamanho", "Calculating size"), go)


@api("disk")
async def disk(q, d, s):
    u = shutil.disk_usage(next(iter(ROOTS.values()), DATA))
    return {"free": u.free, "total": u.total}


@api("read")
async def read_file(q, d, s):
    return await asyncio.to_thread(read, d)


@api("stat")
async def stat(q, d, s):
    return await asyncio.to_thread(about, norm(d.get("path")), real(d.get("path")))


@api("save")
async def save_file(q, d, s):
    return await asyncio.to_thread(save, s, d, who(q))


@api("check")
async def check(q, d, s):
    return {"problems": await asyncio.to_thread(tipos.check, str(d.get("path", "")), str(d.get("text", "")))}


@api("create")
async def create(q, d, s):
    name = good_name(d.get("name"))
    vdir, p = norm(d.get("dir")), folder(d.get("dir")) / name
    try:
        if d.get("folder"):
            p.mkdir()
        else:
            p.touch(exist_ok=False)
    except FileExistsError as e:
        raise Fail(L(f"“{name}” já existe nesta pasta.", f"“{name}” already exists in this folder."), 409) from e
    s.note(who(q), "criou", f"{vdir}/{name}")
    return {"path": f"{vdir}/{name}"}


@api("rename")
async def rename(q, d, s):
    v, p, name = norm(d.get("path")), item(d.get("path")), good_name(d.get("name"))
    dst, new = p.parent / name, f"{norm(d['path']).rpartition('/')[0]}/{name}"
    if os.path.lexists(dst) and not (p.name.lower() == name.lower() and os.path.samefile(p, dst)):
        raise Fail(L(f"“{name}” já existe nesta pasta.", f"“{name}” already exists in this folder."), 409)
    await asyncio.to_thread(spare, [p], ("renomeado", "renamed"))
    os.rename(p, dst)
    s.moved(v, new)
    s.note(who(q), "renomeou", f"{v} → {name}")
    return {"path": new}


@api("transfer")
async def transfer_api(q, d, s):
    user = who(q)
    return await run(q, L("Movendo", "Moving") if d.get("move") else L("Copiando", "Copying"), lambda job: transfer(s, d, user, job))


@api("delete")
async def delete(q, d, s):
    items, user, forever = [(v, item(v)) for v in paths_of(d)], who(q), bool(d.get("permanent"))
    await asyncio.to_thread(spare, [p for _, p in items])

    def go(job):
        sizes = [size_of(p, job) for _, p in items]
        if not forever and sum(sizes) > 1_000_000_000:
            raise Fail(L("É grande demais para a lixeira (mais de 1 GB).", "It’s too large for the trash (over 1 GB)."), 409, need="permanent")
        for (v, p), size in zip(items, sizes):
            job.check()
            if forever:
                shutil.rmtree(p) if is_dir(p) else p.unlink()
            else:
                s.discard(v, p, size, user)
            s.note(user, "apagou de vez" if forever else "apagou", v)
        return {"count": len(items)}
    return await run(q, L("Excluindo", "Deleting"), go)


@api("trash")
async def trash(q, d, s):
    return {"items": [{**x, "cat": tipos.cat(x["name"], x["dir"])} for x in s.trashed() if seen(x["path"])], "days": s.settings["trash_days"]}


@api("trash/restore")
async def trash_restore(q, d, s):
    x, user = s.trashed(d.get("id")), who(q)

    def go(job):
        vdir = x["path"].rpartition("/")[0]
        dest = real(vdir, exist=False)
        dest.mkdir(parents=True, exist_ok=True)
        src = s.trash / x["id"] / "item"
        job.total = size_of(src, job)
        need_space(dest, job.total)
        with s.temp(dest) as tmp:
            copy_any(src, tmp, job)
            new = settle(s, tmp, vdir, dest, x["name"], "keep", user)
        s.purge(x["id"])
        s.note(user, "recuperou", new)
        return {"path": new}
    return await run(q, L("Recuperando", "Recovering"), go)


@api("trash/purge")
async def trash_purge(q, d, s):
    found = s.trashed() if d.get("all") else [s.trashed(d.get("id"))]
    ids = [x["id"] for x in found if seen(x["path"])]

    def go(job):
        for i in ids:
            job.check()
            s.purge(i)
        s.note(who(q), "esvaziou a lixeira" if d.get("all") else "apagou da lixeira", L(f"{len(ids)} itens", f"{len(ids)} items"))
    return await run(q, L("Apagando de vez", "Deleting permanently"), go)


@api("zip")
async def make_zip(q, d, s):
    vdir, dest, items, name, user = norm(d.get("dir")), folder(d.get("dir")), [item(v) for v in paths_of(d)], good_name(d.get("name")), who(q)

    def go(job):
        job.total = sum(size_of(p, job) for p in items)
        need_space(dest, job.total)
        with s.temp(dest) as tmp:
            with open(tmp, "xb") as f:
                zip_into(f, items, job)
            new = settle(s, tmp, vdir, dest, name if name.lower().endswith(".zip") else name + ".zip", "keep", user)
        s.note(user, "compactou", new)
        return {"path": new}
    return await run(q, L("Compactando", "Compressing"), go)


@api("unzip")
async def unzip(q, d, s):
    user = who(q)
    return await run(q, L("Extraindo", "Extracting"), lambda job: unpack(s, d, user, job))


@api("search")
async def search_api(q, d, s):
    return await run(q, L("Procurando", "Searching"), lambda job: search(d, job))


# envio em pedaços: passa pelos limites de tamanho dos acessos remotos e continua depois de uma queda
@api("upload")
async def upload_begin(q, d, s):
    rel = [good_name(x) for x in str(d.get("name", "")).split("/")]
    size, vdir, mode = int(d.get("size", 0)), norm(d.get("dir")), d.get("mode", "ask")
    top = folder(vdir)
    if size < 0:
        raise Fail(L("Pedido inválido.", "Invalid request."))
    need_space(top, size)
    vdir = "/".join([vdir, *rel[:-1]])
    dest = real(vdir, exist=False)
    conflict(dest, rel[-1:], mode)
    if mode == "replace" and is_dir(dest / rel[-1]):
        raise Fail(L(f"“{rel[-1]}” é uma pasta. Ela não pode ser trocada por um arquivo.", f"“{rel[-1]}” is a folder. It can’t be replaced by a file."))
    try:
        dest.mkdir(parents=True, exist_ok=True)
    except (FileExistsError, NotADirectoryError) as e:
        raise Fail(L(f"Já existe um arquivo com o nome da pasta “{rel[-2]}”.", f"A file already has the name of the folder “{rel[-2]}”.")) from e
    u = {"tmp": s.temp_new(dest), "dest": dest, "vdir": vdir, "name": rel[-1], "size": size, "mode": mode, "seen": time.time(), "busy": False}
    u["tmp"].touch()
    uid = secrets.token_hex(12)
    q.app["uploads"][uid] = u
    return {"id": uid}


@r.put("/api/upload/{id}/{offset:\\d+}")
async def upload_part(q):
    u = q.app["uploads"].get(q.match_info["id"])
    if not u:
        raise Fail(L("Este envio expirou. Comece de novo.", "This upload expired. Start again."), 404)
    have = u["tmp"].stat().st_size
    if u["busy"] or int(q.match_info["offset"]) != have:
        return web.json_response({"error": L("Fora de ordem.", "Out of order."), "have": have}, status=409)
    u["busy"] = True
    try:
        with open(u["tmp"], "ab") as f:
            async for data in q.content.iter_chunked(CHUNK):
                have += len(data)
                if have > u["size"]:
                    raise Fail(L("O arquivo mudou durante o envio. Tente de novo.", "The file changed during the upload. Try again."))
                await asyncio.to_thread(f.write, data)
    finally:
        u["busy"], u["seen"] = False, time.time()
    return web.json_response({"have": have})


@api("upload/end")
async def upload_end(q, d, s):
    u = q.app["uploads"].pop(d.get("id"), None)
    if not u:
        raise Fail(L("Este envio expirou. Comece de novo.", "This upload expired. Start again."), 404)
    try:
        if d.get("cancel"):
            return {}
        if u["tmp"].stat().st_size != u["size"]:
            raise Fail(L("O arquivo chegou incompleto. Tente de novo.", "The file arrived incomplete. Try again."))
        new = await asyncio.to_thread(settle, s, u["tmp"], u["vdir"], u["dest"], u["name"], u["mode"], who(q))
        s.note(who(q), "enviou", new)
        return {"path": new, "warn": tipos.warn(new)}
    finally:
        s.temp_end(u["tmp"])


# ---------- baixar e mostrar ----------
def unpack_ref(q):
    try:
        ref = q.match_info["ref"]
        return json.loads(base64.urlsafe_b64decode(ref + "=" * (-len(ref) % 4)))
    except ValueError as e:
        raise Fail(L("Endereço inválido.", "Invalid address.")) from e


def attach(name):
    plain = re.sub(r'[^\w. ()-]', "_", name, flags=re.A)
    return {"Content-Disposition": f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"}


class Pipe:
    """Arquivo falso onde o zip escreve e a resposta lê, sem ocupar disco."""
    def __init__(self, resp, loop):
        self.resp, self.loop, self.buf, self.n = resp, loop, bytearray(), 0

    def write(self, b):
        self.buf += b
        self.n += len(b)
        if len(self.buf) >= 256_000:
            self.flush()
        return len(b)

    def tell(self):
        return self.n

    def flush(self):
        if self.buf:
            asyncio.run_coroutine_threadsafe(self.resp.write(bytes(self.buf)), self.loop).result(300)
            self.buf.clear()


@api("ticket")
async def ticket(q, d, s):
    """Troca a lista de itens por um endereço curto, que vale uma hora."""
    ps, tid, now = paths_of(d), secrets.token_urlsafe(18), time.time()
    [item(p) for p in ps]
    q.app["tickets"][tid] = (now, ps)
    for k, (t, _) in list(q.app["tickets"].items()):
        if now - t > 3600:
            del q.app["tickets"][k]
    return {"id": tid}


@r.get("/api/baixar/{id}")
async def download(q):
    s = q.app["store"]
    if q.match_info["id"] not in q.app["tickets"]:
        raise Fail(L("Este link expirou. Peça para baixar de novo.", "This link expired. Start the download again."), 404)
    ps = q.app["tickets"][q.match_info["id"]][1]
    items = [real(p, follow=len(ps) == 1) for p in ps]
    s.note(who(q), "baixou", ps[0] + (L(f" e mais {len(ps) - 1}", f" and {len(ps) - 1} more") if len(ps) > 1 else ""))
    if len(items) == 1 and items[0].is_file():
        return web.FileResponse(items[0], headers={**attach(ps[0].rpartition("/")[2]), "Content-Type": "application/octet-stream"})
    name = ps[0].rpartition("/")[2] if len(ps) == 1 else "arquivos"
    resp = web.StreamResponse(headers={**attach(f"{name}.zip"), "Content-Type": "application/zip"})
    await resp.prepare(q)
    pipe = Pipe(resp, asyncio.get_running_loop())
    await asyncio.to_thread(zip_into, pipe, items, Job(""))
    await asyncio.to_thread(pipe.flush)
    await resp.write_eof()
    return resp


MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp", "bmp": "image/bmp", "ico": "image/x-icon", "avif": "image/avif",
        "svg": "image/svg+xml", "mp3": "audio/mpeg", "wav": "audio/wav", "ogg": "audio/ogg", "m4a": "audio/mp4", "flac": "audio/flac", "aac": "audio/aac", "opus": "audio/ogg",
        "mp4": "video/mp4", "m4v": "video/mp4", "webm": "video/webm", "mov": "video/quicktime", "mkv": "video/x-matroska", "pdf": "application/pdf"}


@r.get("/api/ver/{ref}")
async def raw(q):
    p = real(unpack_ref(q))
    mime = MIME.get(p.suffix[1:].lower())
    if not mime or not p.is_file():
        raise Fail(L("Este arquivo não tem visualização.", "This file has no preview."))
    head = {"Content-Type": mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache"}
    if mime != "application/pdf":  # um SVG pode trazer código: aberto direto, ele não roda
        head["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'; sandbox"
    return web.FileResponse(p, headers=head)


# ---------- versões ----------
def text_of(raw):
    got = tipos.decode(raw) if raw is not None else ("", "")
    return got[0].replace("\r\n", "\n") if got else None


@api("versions")
async def versions(q, d, s):
    v = norm(d.get("path"))
    g, rel = find_repo(v)
    log_ = []
    if g:
        with contextlib.suppress(Fail):
            log_ = await asyncio.to_thread(g.log, rel)
    return {"versions": [{**x, "why": shown(x["why"])} for x in s.versions(v)], "commits": log_}


@api("version")
async def version(q, d, s):
    row, data = s.version(d.get("id"))
    norm(row["path"])
    return {**row, "text": text_of(data)}


@api("version/keep")
async def version_keep(q, d, s):
    v = norm(d.get("path"))
    if not await asyncio.to_thread(s.keep, v, real(v), who(q), "guardada por você"):
        raise Fail(L("Este arquivo é grande demais para o histórico (mais de 20 MB).", "This file is too large for the history (over 20 MB)."))


@api("version/restore")
async def version_restore(q, d, s):
    row, data = s.version(d.get("id"))
    return await asyncio.to_thread(restore_text, s, row["path"], data, who(q), "restaurou")


@api("versions/clear")
async def versions_clear(q, d, s):
    s.q("DELETE FROM versions")
    await asyncio.to_thread(s.clean)


# ---------- Git ----------
def find_repo(v):
    """Repositório que contém o caminho: (Git, caminho dentro dele)."""
    v = norm(v)
    base = v
    while base:
        p = real(base, exist=False)
        if (p / ".git").exists():
            g = Git(p)
            g.base = base
            return g, v[len(base) + 1:]
        base = base.rpartition("/")[0]
    return None, ""


def repo(d):
    g, _ = find_repo(d.get("repo"))
    if not g or g.base != norm(d.get("repo")):
        raise Fail(L("Esta pasta não tem controle de versão.", "This folder has no version control."), 404)
    return g


def rel_path(v):
    if not isinstance(v, str) or not v or v.startswith("/") or ".." in v.split("/") or "\0" in v:
        raise Fail(L("Caminho inválido.", "Invalid path."))
    return v


@api("git/repos")
async def git_repos(q, d, s):
    def go():
        out = []
        for n, p in roots().items():
            out += [n] if (p / ".git").exists() else []
            with contextlib.suppress(OSError):
                out += [f"{n}/{x.name}" for x in sorted(p.iterdir()) if is_dir(x) and (x / ".git").exists()]
        return out
    out = await asyncio.to_thread(go)
    if d.get("path"):
        g, _ = find_repo(d["path"])
        if g and g.base not in out:
            out.append(g.base)
    return {"repos": out}


@api("git/init")
async def git_init(q, d, s):
    v, p = norm(d.get("path")), folder(d.get("path"))
    if (p / ".git").exists():
        raise Fail(L("Esta pasta já tem controle de versão.", "This folder already has version control."))
    await asyncio.to_thread(Git(p).init, v == "homeassistant")
    s.note(who(q), "ligou o Git em", v)
    return {"repo": v}


@api("git/status")
async def git_status(q, d, s):
    g = repo(d)
    st, branch, log_ = await asyncio.gather(asyncio.to_thread(g.status), asyncio.to_thread(g.branch), asyncio.to_thread(g.log))
    return {"repo": g.base, "branch": branch, "changes": [{**c, "cat": tipos.cat(c["path"].rstrip("/"), c["path"].endswith("/")), "warn": tipos.warn(f"{g.base}/{c['path']}")} for c in st[:1000]], "total": len(st), "log": log_}


@api("git/log")
async def git_log(q, d, s):
    return {"log": await asyncio.to_thread(repo(d).log, None, max(0, int(d.get("skip", 0))))}


@api("git/commit")
async def git_commit(q, d, s):
    g, msg, user = repo(d), str(d.get("msg") or "").strip()[:2000], who(q)
    ps = [rel_path(p) for p in d.get("paths") or []]
    if not ps or not msg:
        raise Fail(L("Marque os arquivos e escreva o que mudou.", "Select the files and write what changed."))

    def go(job):
        g.commit(ps, msg, user)
        s.note(user, "gravou no Git", f"{g.base}: {msg[:80]}")
    return await run(q, L("Gravando", "Committing"), go)


@api("git/show")
async def git_show(q, d, s):
    return {"files": (await asyncio.to_thread(repo(d).files, d.get("commit")))[:1000]}


@api("git/diff")
async def git_diff(q, d, s):
    """Antes e depois: de um commit, ou do último commit para o disco."""
    g, path = repo(d), rel_path(d.get("path"))
    if d.get("commit"):
        before = text_of(await asyncio.to_thread(g.blob, d["commit"], path, True))
        after = text_of(await asyncio.to_thread(g.blob, d["commit"], path))
    else:
        p = real(f"{g.base}/{path}", exist=False)
        if p.is_file() and p.stat().st_size > EDIT_MAX:
            raise Fail(L("Este arquivo é grande demais para comparar.", "This file is too large to compare."))
        before = text_of(await asyncio.to_thread(g.blob, "HEAD", path) if g.head() else None)
        after = text_of(p.read_bytes() if p.is_file() else None)
    return {"before": before, "after": after}


@api("git/restore")
async def git_restore(q, d, s):
    g, path = repo(d), rel_path(d.get("path"))
    data = await asyncio.to_thread(g.blob, d.get("commit") or "HEAD", path)
    if data is None:
        raise Fail(L("O arquivo não existia nesta versão.", "The file didn’t exist in this version."))
    return await asyncio.to_thread(restore_text, s, f"{g.base}/{path}", data, who(q), "restaurou do Git")


# ---------- Home Assistant ----------
async def ask(app, method, path, body=None, timeout=20):
    try:
        async with app["sup"].request(method, SUPERVISOR + path, json=body, headers={"Authorization": f"Bearer {TOKEN}"}, timeout=ClientTimeout(total=timeout)) as a:
            data = await a.json(content_type=None) if a.content_length != 0 else None
            return a.status, data
    except (ClientError, OSError, asyncio.TimeoutError, ValueError) as e:
        raise Fail(L("O Home Assistant não respondeu.", "Home Assistant didn’t respond."), 502) from e


@api("system")
async def system(q, d, s):
    """Se o app aparece na barra lateral do Home Assistant (None quando não dá para saber)."""
    if isinstance(d.get("sidebar"), bool):
        st, _ = await ask(q.app, "POST", "/addons/self/options", {"ingress_panel": d["sidebar"]})
        if st != 200:
            raise Fail(L("O Supervisor não deixou mudar a barra lateral. Use a página do app no Home Assistant.", "The Supervisor didn’t allow changing the sidebar. Use the app’s page in Home Assistant."), 502)
    try:
        st, j = await ask(q.app, "GET", "/addons/self/info")
        return {"sidebar": j["data"]["ingress_panel"] if st == 200 else None}
    except (Fail, KeyError, TypeError):
        return {"sidebar": None}


@api("ha/check")
async def ha_check(q, d, s):
    async def go(job):
        st, j = await ask(q.app, "POST", "/core/api/config/core/check_config", timeout=300)
        if st != 200 or not isinstance(j, dict):
            raise Fail(L(f"O Home Assistant não conseguiu verificar (erro {st}).", f"Home Assistant couldn’t run the check (error {st})."), 502)
        return {"ok": j.get("result") == "valid", "errors": j.get("errors") or "", "warnings": j.get("warnings") or ""}
    return await run(q, L("Verificando a configuração", "Checking configuration"), go)


@api("ha/reload")
async def ha_reload(q, d, s):
    async def go(job):
        st, _ = await ask(q.app, "POST", "/core/api/services/homeassistant/reload_all", {}, timeout=120)
        if st != 200:
            raise Fail(L("O Home Assistant não recarregou. Verifique a configuração.", "Home Assistant didn’t reload. Check the configuration."), 502)
        s.note(who(q), "recarregou o YAML", "Home Assistant")
    return await run(q, L("Recarregando", "Reloading"), go)


@api("ha/words")
async def ha_words(q, d, s):
    """Entidades e ações, para as sugestões do editor."""
    c = q.app["words"]
    if time.time() - c.get("at", 0) > 60:
        (a, states), (b, acts) = await asyncio.gather(ask(q.app, "GET", "/core/api/states"), ask(q.app, "GET", "/core/api/services"))
        if a != 200 or b != 200:
            raise Fail(L("Não consegui ler as entidades.", "Couldn’t read the entities."), 502)
        c.update(at=time.time(), entities=[[x["entity_id"], str(x["attributes"].get("friendly_name") or "")] for x in states],
                 actions=[f"{x['domain']}.{n}" for x in acts for n in x["services"]])
    return {"entities": c["entities"], "actions": c["actions"]}


# ---------- Google Drive ----------
def drive_on(q):
    if not q.app["store"].settings["drive"]:
        raise Fail(L("O Google Drive não está ligado no Assis Files.", "Google Drive isn’t turned on in Assis Files."), 403)
    return q.app["drive"]


@api("drive")
async def drive_list(q, d, s):
    dr = q.app["drive"]
    accs = dr.accounts()
    if not accs or not s.settings["drive"]:
        return {"found": bool(accs), "on": False}
    acc = d.get("acc") if any(a["id"] == d.get("acc") for a in accs) else accs[0]["id"]
    items = await dr.list(acc, d.get("folder"))
    return {"found": True, "on": True, "accounts": accs, "acc": acc, "items": [{**i, "cat": tipos.cat(i["name"], i["dir"])} for i in items], "quota": None if d.get("folder") else await dr.quota(acc)}


@api("drive/send")
async def drive_send(q, d, s):
    dr, items, acc, user = drive_on(q), [(v, real(v)) for v in paths_of(d)], d.get("acc") or q.app["drive"].accounts()[0]["id"], who(q)

    async def go(job):
        parent = await dr.home(acc)
        for v, p in items:
            job.label, name = L(f"Enviando {p.name}", f"Sending {p.name}"), v.rpartition("/")[2]
            if p.is_dir():
                need_space(s.tmp, await asyncio.to_thread(size_of, p, job))
                with s.temp(s.tmp) as tmp:
                    def pack():
                        with open(tmp, "xb") as f:
                            zip_into(f, [p], job)
                    job.label, job.pos = L(f"Compactando {p.name}", f"Compressing {p.name}"), 0
                    await asyncio.to_thread(pack)
                    job.label = L(f"Enviando {p.name}.zip", f"Sending {p.name}.zip")
                    await dr.upload(acc, tmp, name + ".zip", parent, job)
            else:
                await dr.upload(acc, p, name, parent, job)
            s.note(user, "enviou ao Drive", v)
        return {"count": len(items)}
    return await run(q, L("Enviando ao Google Drive", "Sending to Google Drive"), go)


@api("drive/get")
async def drive_get(q, d, s):
    dr, vdir, dest, mode, user = drive_on(q), norm(d.get("dest")), folder(d.get("dest")), d.get("mode", "ask"), who(q)

    async def go(job):
        meta = await dr.meta(d.get("acc"), d.get("id"))
        if meta["mimeType"].startswith("application/vnd.google-apps"):
            raise Fail(L("Este item não pode ser baixado para cá.", "This item can’t be downloaded here."))
        name = good_name(meta["name"].replace("/", "-"))
        job.label = L(f"Baixando {name}", f"Downloading {name}")
        conflict(dest, [name], mode)
        need_space(dest, int(meta.get("size", 0)))
        with s.temp(dest) as tmp:
            await dr.download(d.get("acc"), meta, tmp, job)
            new = await asyncio.to_thread(settle, s, tmp, vdir, dest, name, mode, user)
        s.note(user, "trouxe do Drive", new)
        return {"path": new}
    return await run(q, L("Baixando do Google Drive", "Downloading from Google Drive"), go)


@api("drive/trash")
async def drive_trash(q, d, s):
    name = await drive_on(q).trash(d.get("acc"), d.get("id"))
    s.note(who(q), "apagou no Drive", name)


# ---------- ajustes ----------
RULES = {"theme": lambda v: v in ("auto", "grafite", "preto", "floresta", "claro"), "lang": lambda v: v in idioma.LANGS, "keep": lambda v: v in (10, 50, 200), "days": lambda v: v in (0, 30, 90, 365),
         "trash_days": lambda v: v in (1, 7, 30, 90), **{k: lambda v: isinstance(v, bool) for k in ("backup", "side", "review", "hidden", "drive", "protect")}}


def protect(store):
    global PROTECT
    PROTECT = store.settings["protect"]


@api("settings")
async def settings(q, d, s):
    if d.get("protect") is False and s.settings["protect"] and d.get("confirm") is not True:
        raise Fail(L("Confirme para desligar a proteção.", "Confirm to turn off protection."), 409, need="confirm")
    for k, v in d.items():
        if k in RULES and RULES[k](v):
            s.settings[k] = v
            if k in ("backup", "drive", "protect"):
                s.note(who(q), "ligou" if v else "desligou", {"backup": "backup antes de salvar", "drive": "Google Drive", "protect": "proteção contra acesso total"}[k])
    protect(s)
    idioma.use(s.settings["lang"])
    s.save()
    return s.settings


@api("fav")
async def fav(q, d, s):
    v = norm(d.get("path"))
    favs = [f for f in s.d["favs"] if f != v]
    s.d["favs"] = favs + [v] if d.get("on") else favs
    s.save()
    return {"favs": [f for f in s.d["favs"] if seen(f)]}


@api("log")
async def activity(q, d, s):
    return {"items": [{**x, "act": shown(x["act"]), "path": shown(x["path"])} for x in s.q("SELECT * FROM log ORDER BY id DESC LIMIT 200")]}


# ---------- servidor ----------
INDEX = (HERE / "web" / "index.html").read_text().replace("__V__", VERSION + ("-" + secrets.token_hex(3) if DEV else ""))
CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"


@r.get("/")
async def index(q):
    return web.Response(text=INDEX, content_type="text/html", headers={"Cache-Control": "no-store", "Content-Security-Policy": CSP, "Referrer-Policy": "no-referrer"})


DENIED = ("Sem permissão para mexer neste item.", "No permission to change this item.")
ERRNO = {errno.EACCES: DENIED, errno.EPERM: DENIED, errno.EROFS: ("Esta pasta é só para leitura.", "This folder is read-only."), errno.ENOSPC: ("O disco está cheio.", "The disk is full."),
         errno.ENOENT: ("Não encontrei este item. Ele pode ter sido movido ou apagado.", "Couldn’t find this item. It may have been moved or deleted."),
         errno.ENAMETOOLONG: ("O nome ou o caminho é longo demais.", "The name or path is too long."), errno.ENOTEMPTY: ("A pasta não está vazia.", "The folder isn’t empty."),
         errno.ENOTDIR: ("O caminho passa por um arquivo, não por uma pasta.", "The path goes through a file, not a folder."),
         errno.ELOOP: ("Este link aponta para ele mesmo.", "This link points to itself."), errno.ETXTBSY: ("O arquivo está em uso.", "The file is in use.")}


@web.middleware
async def guard(q, handler):
    # Só o ingress do Home Assistant fala com o app; ele já exige login de administrador.
    if not DEV and q.remote not in ("172.30.32.2", "127.0.0.1"):
        return web.json_response({"error": L("Abra pelo Home Assistant.", "Open it from Home Assistant.")}, status=403)
    if q.method != "GET" and q.headers.get("X-Assis") != "1":
        return web.json_response({"error": L("Pedido inválido.", "Invalid request.")}, status=403)
    try:
        return await handler(q)
    except Fail as e:
        return web.json_response(e.body, status=e.status)
    except (ConnectionError, asyncio.CancelledError):
        raise
    except OSError as e:
        log.warning("%s: %s", q.path[:40], e.strerror or type(e).__name__)
        return web.json_response({"error": L(*ERRNO.get(e.errno, (f"O sistema recusou: {e.strerror or 'erro de disco'}.", f"The system refused: {e.strerror or 'disk error'}.")))}, status=400)
    except (json.JSONDecodeError, TypeError, ValueError, KeyError, AttributeError) as e:
        log.warning("Pedido inválido em %s: %s", q.path[:40], type(e).__name__, exc_info=DEV)
        return web.json_response({"error": L("Pedido inválido.", "Invalid request.")}, status=400)


async def housekeeping(app):
    n = 0
    while True:
        now = time.time()
        for k, u in list(app["uploads"].items()):
            if not u["busy"] and now - u["seen"] > 3600:
                app["uploads"].pop(k)
                app["store"].temp_end(u["tmp"])
        for k, j in list(app["jobs"].items()):
            if j.ended and now - j.ended > 600:
                app["jobs"].pop(k)
                if not j.task.cancelled():
                    j.task.exception()
        if n % 60 == 0:
            try:
                await asyncio.to_thread(app["store"].clean)
            except Exception:
                log.exception("Falha na limpeza")
        n += 1
        await asyncio.sleep(60)


def supervisor_connector():
    """Caminho até o Supervisor: o socket do app ou, em versões antigas, a rede."""
    return UnixConnector(path=SOCKET) if SOCKET and os.path.exists(SOCKET) else None


async def life(app):
    app["http"] = ClientSession(timeout=ClientTimeout(total=60))
    app["sup"] = ClientSession(connector=supervisor_connector(), timeout=ClientTimeout(total=60))
    app["drive"] = Drive(ROOTS.get("homeassistant", BASE / "homeassistant"), app["http"])
    task = asyncio.create_task(housekeeping(app))
    yield
    task.cancel()
    for j in app["jobs"].values():
        j.stop = True
    for u in app["uploads"].values():
        app["store"].temp_end(u["tmp"])
    await app["http"].close()
    await app["sup"].close()


def make():
    app = web.Application(middlewares=[guard], client_max_size=40_000_000)
    app["store"], app["jobs"], app["uploads"], app["words"], app["tickets"] = Store(DATA), {}, {}, {}, {}
    idioma.use(app["store"].settings["lang"])
    protect(app["store"])
    app.add_routes(r)
    app.router.add_static("/", HERE / "web")
    app.cleanup_ctx.append(life)
    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")
    log.info("Assis Files %s", VERSION)
    web.run_app(make(), port=int(os.environ.get("AF_PORT", "8099")), access_log=None, print=None, shutdown_timeout=3)
