"""Dados do app: ajustes, versões guardadas, lixeira, atividade. E o controle de versão com Git."""
import contextlib
import errno
import gzip
import hashlib
import json
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import time
from pathlib import Path

from idioma import L

DEFAULTS = {"lang": "en", "protect": True, "theme": "grafite", "backup": True, "side": False, "review": False, "keep": 50, "days": 90, "trash_days": 30, "hidden": False, "drive": False}
VERSION_MAX = 20_000_000
TEMP = ".assis-tmp-"


class Fail(Exception):
    """Erro para mostrar à pessoa. "need" diz à tela que falta uma decisão."""
    def __init__(self, msg, status=400, **extra):
        super().__init__(msg)
        self.status, self.body = status, {"error": msg, **extra}


class Store:
    def __init__(self, data):
        self.data = Path(data)
        self.blobs, self.trash, self.tmp = self.data / "versoes", self.data / "lixeira", self.data / "tmp"
        shutil.rmtree(self.tmp, ignore_errors=True)
        for d in (self.data, self.blobs, self.trash, self.tmp):
            d.mkdir(parents=True, exist_ok=True)
        for d in (self.blobs, self.trash, self.tmp):
            os.chmod(d, 0o700)
        self.path = self.data / "ajustes.json"
        self.d = {"settings": {}, "favs": ["homeassistant/configuration.yaml", "homeassistant/automations.yaml"]}
        if self.path.exists():
            with contextlib.suppress(ValueError):
                self.d.update(json.loads(self.path.read_text()))
        self.d["settings"] = {**DEFAULTS, **self.d["settings"]}
        self.db().executescript("""PRAGMA journal_mode=WAL;
          CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY, path TEXT, time REAL, size INTEGER, hash TEXT, user TEXT, why TEXT);
          CREATE INDEX IF NOT EXISTS versions_path ON versions(path, id);
          CREATE TABLE IF NOT EXISTS trash(id TEXT PRIMARY KEY, path TEXT, name TEXT, time REAL, size INTEGER, dir INTEGER, user TEXT);
          CREATE TABLE IF NOT EXISTS temps(path TEXT);
          CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, time REAL, user TEXT, act TEXT, path TEXT);""")
        os.chmod(self.data / "assis-files.db", 0o600)
        for r in self.q("SELECT path FROM temps"):  # sobras de uma queda no meio de uma cópia ou envio
            p = Path(r["path"])
            if p.name.startswith(TEMP) and os.path.lexists(p):
                shutil.rmtree(p, ignore_errors=True) if p.is_dir() and not p.is_symlink() else p.unlink()
        self.q("DELETE FROM temps")

    def db(self):
        # uma conexão por uso: as operações rodam em threads diferentes
        c = sqlite3.connect(self.data / "assis-files.db", isolation_level=None, timeout=15)
        c.row_factory = sqlite3.Row
        return c

    def q(self, sql, *args):
        with contextlib.closing(self.db()) as c:
            return [dict(r) for r in c.execute(sql, args).fetchall()]

    @property
    def settings(self):
        return self.d["settings"]

    def save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.d, ensure_ascii=False, indent=1))
        os.replace(tmp, self.path)

    def note(self, user, act, path):
        self.q("INSERT INTO log(time,user,act,path) VALUES(?,?,?,?)", time.time(), user, act, path)

    @contextlib.contextmanager
    def temp(self, folder):
        """Nome provisório na mesma pasta do destino, para trocar de uma vez só no fim."""
        p = self.temp_new(folder)
        try:
            yield p
        finally:
            self.temp_end(p)

    def temp_new(self, folder):
        p = Path(folder) / (TEMP + secrets.token_hex(6))
        self.q("INSERT INTO temps VALUES(?)", str(p))
        return p

    def temp_end(self, p):
        if os.path.lexists(p):
            shutil.rmtree(p, ignore_errors=True) if p.is_dir() and not p.is_symlink() else p.unlink()
        self.q("DELETE FROM temps WHERE path=?", str(p))

    # versões
    def keep(self, vpath, real, user, why):
        """Guarda o conteúdo atual do arquivo. Devolve True se há uma cópia dele guardada."""
        real = Path(real)
        if not real.is_file() or real.stat().st_size > VERSION_MAX:
            return False
        raw = real.read_bytes()
        h = hashlib.sha256(raw).hexdigest()
        last = self.q("SELECT hash FROM versions WHERE path=? ORDER BY id DESC LIMIT 1", vpath)
        if last and last[0]["hash"] == h:
            return True
        blob = self.blobs / h[:2] / f"{h}.gz"
        if not blob.exists():
            blob.parent.mkdir(exist_ok=True)
            tmp = blob.with_suffix("." + secrets.token_hex(4))
            tmp.write_bytes(gzip.compress(raw, 6))
            os.replace(tmp, blob)
        self.q("INSERT INTO versions(path,time,size,hash,user,why) VALUES(?,?,?,?,?,?)", vpath, time.time(), len(raw), h, user, why)
        self.q("DELETE FROM versions WHERE path=? AND id NOT IN (SELECT id FROM versions WHERE path=? ORDER BY id DESC LIMIT ?)", vpath, vpath, self.settings["keep"])
        return True

    def versions(self, vpath):
        return self.q("SELECT id,time,size,user,why FROM versions WHERE path=? ORDER BY id DESC", vpath)

    def version(self, vid):
        r = self.q("SELECT * FROM versions WHERE id=?", int(vid))
        if not r:
            raise Fail(L("Esta versão não existe mais.", "This version no longer exists."), 404)
        return r[0], gzip.decompress((self.blobs / r[0]["hash"][:2] / f"{r[0]['hash']}.gz").read_bytes())

    def moved(self, old, new):
        for r in self.q("SELECT DISTINCT path FROM versions WHERE path=? OR substr(path,1,?)=?", old, len(old) + 1, old + "/"):
            self.q("UPDATE versions SET path=? WHERE path=?", new + r["path"][len(old):], r["path"])
        favs = [new + f[len(old):] if f == old or f.startswith(old + "/") else f for f in self.d["favs"]]
        if favs != self.d["favs"]:
            self.d["favs"] = favs
            self.save()

    # lixeira
    def discard(self, vpath, real, size, user):
        tid = secrets.token_hex(8)
        box = self.trash / tid
        box.mkdir()
        real = Path(real)
        is_dir = real.is_dir() and not real.is_symlink()
        # copia, registra e só então apaga o original: uma falha no meio nunca perde o arquivo
        try:
            try:
                os.rename(real, box / "item")
                gone = True
            except OSError as e:
                if e.errno != errno.EXDEV:
                    raise
                gone = False
                if shutil.disk_usage(box).free < size + 200_000_000:
                    raise Fail(L("Não há espaço para guardar na lixeira.", "There is no space to keep this in the trash."), 409, need="permanent") from e
                if is_dir:
                    shutil.copytree(real, box / "item", symlinks=True)
                else:
                    shutil.copy2(real, box / "item", follow_symlinks=False)
        except BaseException as e:
            shutil.rmtree(box, ignore_errors=True)
            if isinstance(e, shutil.Error):
                raise Fail(L("Há itens nesta pasta que não podem ir para a lixeira.", "Some items in this folder can’t go to the trash."), 409, need="permanent") from e
            raise
        self.q("INSERT INTO trash VALUES(?,?,?,?,?,?,?)", tid, vpath, real.name, time.time(), size, is_dir, user)
        if not gone:
            shutil.rmtree(real) if is_dir else real.unlink()

    def trashed(self, tid=None):
        if tid is None:
            return self.q("SELECT * FROM trash ORDER BY time DESC")
        r = self.q("SELECT * FROM trash WHERE id=?", str(tid))
        if not r:
            raise Fail(L("Este item não está mais na lixeira.", "This item is no longer in the trash."), 404)
        return r[0]

    def purge(self, tid):
        r = self.trashed(tid)
        shutil.rmtree(self.trash / r["id"], ignore_errors=True)
        self.q("DELETE FROM trash WHERE id=?", r["id"])

    def clean(self):
        s, now = self.settings, time.time()
        if s["days"]:
            self.q("DELETE FROM versions WHERE time<?", now - 86400 * s["days"])
        for r in self.q("SELECT id FROM trash WHERE time<?", now - 86400 * s["trash_days"]):
            self.purge(r["id"])
        self.q("DELETE FROM log WHERE id<=(SELECT COALESCE(MAX(id),0)-2000 FROM log)")
        used = {r["hash"] for r in self.q("SELECT DISTINCT hash FROM versions")}
        for f in self.blobs.glob("*/*"):
            if f.stem not in used and now - f.stat().st_mtime > 600:
                f.unlink(missing_ok=True)


# ---------- Git ----------
IGNORE = """secrets.yaml
.storage/
.cloud/
.ssh/
.env
*.key
*.pem
*.db
*.db-shm
*.db-wal
*.sqlite
*.log
*.log.*
*.bak
__pycache__/
.ha_run.lock
.uuid
.HA_VERSION
/backups/
/deps/
/tts/
/image/
/www/community/
/.esphome/
/zigbee2mqtt/log/
"""
HEX = re.compile(r"[0-9a-f]{4,64}")


class Git:
    def __init__(self, folder):
        self.dir = str(folder)

    def run(self, *args, data=None, raw=False, ok=(0,)):
        # nada do repositório pode executar programas: sem ganchos, sem monitor, sem diff externo
        cmd = ["git", "--literal-pathspecs", "-c", "safe.directory=*", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.quotePath=false",
               "-c", "commit.gpgsign=false", "-c", "protocol.allow=never", "-c", "gc.auto=0", "-C", self.dir, *args]
        env = {"PATH": os.environ.get("PATH", ""), "HOME": "/nonexistent", "LC_ALL": "C.UTF-8", "GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1",
               "GIT_OPTIONAL_LOCKS": "0"}
        try:
            p = subprocess.run(cmd, input=data, capture_output=True, timeout=120, env=env)
        except FileNotFoundError as e:
            raise Fail(L("O Git não está instalado.", "Git isn’t installed."), 500) from e
        except subprocess.TimeoutExpired as e:
            raise Fail(L("O Git demorou demais para responder.", "Git took too long to respond."), 504) from e
        if p.returncode not in ok:
            msg = p.stderr.decode("utf-8", "replace").strip().split("\n")[-1]
            raise Fail(L("Outro programa está usando este repositório. Tente de novo.", "Another program is using this repository. Try again.") if "index.lock" in msg else L(f"O Git recusou: {msg[:300]}", f"Git refused: {msg[:300]}"))
        return p.stdout if raw else p.stdout.decode("utf-8", "replace")

    def init(self, ha):
        with contextlib.suppress(FileExistsError), open(Path(self.dir) / ".gitignore", "x") as f:
            f.write(L("# Criado pelo Assis Files: senhas e dados internos ficam fora do histórico\n", "# Created by Assis Files: passwords and internal data stay out of the history\n") + IGNORE if ha else "secrets.yaml\n.env\n*.key\n*.log\n*.bak\n__pycache__/\n")
        self.run("init", "-q", "-b", "main")

    def head(self):
        return self.run("rev-parse", "-q", "--verify", "HEAD", ok=(0, 1)).strip()

    def status(self):
        out = []
        for e in self.run("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal").split("\0"):
            if e:
                x = e[:2]
                out.append({"path": e[3:], "st": "novo" if x == "??" or "A" in x else "conflito" if "U" in x else "apagado" if "D" in x else "mudou"})
        return out

    def branch(self):
        return self.run("symbolic-ref", "-q", "--short", "HEAD", ok=(0, 1)).strip()

    def commit(self, paths, msg, user):
        spec = "\0".join(paths).encode()
        self.run("add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul", data=spec)
        who = re.sub(r"[<>\n\r]", "", user or "") or "Assis Files"
        self.run("-c", f"user.name={who}", "-c", "user.email=assis-files@local", "commit", "-q", "-m", msg, "--only", "--pathspec-from-file=-", "--pathspec-file-nul", data=spec)

    def log(self, path=None, skip=0, n=30):
        if not self.head():
            return []
        args = ["log", "--format=%H%x1f%an%x1f%at%x1f%s%x1e", f"-n{n}", f"--skip={skip}"] + (["--", path] if path else [])
        return [dict(zip(("id", "user", "time", "msg"), (h, a, int(t), s))) for h, a, t, s in
                (r.strip("\n").split("\x1f") for r in self.run(*args).split("\x1e") if r.strip())]

    def sha(self, ref):
        if not isinstance(ref, str) or not (ref == "HEAD" or HEX.fullmatch(ref)):
            raise Fail(L("Versão inválida.", "Invalid version."))
        return ref

    def files(self, ref):
        p = self.run("diff-tree", "--root", "-r", "-m", "--first-parent", "--no-commit-id", "--name-status", "--no-renames", "-z", self.sha(ref)).split("\0")
        return [{"path": f, "st": {"A": "novo", "D": "apagado"}.get(s, "mudou")} for s, f in zip(p[::2], p[1::2])]

    def blob(self, ref, path, parent=False):
        """Conteúdo do arquivo naquela versão, ou None se ele não existia."""
        self.sha(ref)
        name = f"{ref}{'^' if parent else ''}:{path}"
        # -e só confere se existe
        try:
            self.run("cat-file", "-e", name)
        except Fail:
            return None
        return self.run("cat-file", "blob", name, raw=True)
