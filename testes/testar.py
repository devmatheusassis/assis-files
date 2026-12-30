"""Testes do servidor, contra o simulador. Uso: python testes/testar.py"""
import asyncio
import base64
import io
import json
import os
import tarfile
import tempfile
import time
import zipfile
from pathlib import Path

from aiohttp import ClientSession, web

import simular

N = 0


def ok(cond, nome):
    global N
    assert cond, nome
    N += 1


async def main():
    with tempfile.TemporaryDirectory() as t:
        app, run = await simular.ligar(t)
        url, ha, base = f"http://127.0.0.1:{run.addresses[0][1]}", Path(t) / "ha/homeassistant", Path(t) / "ha"
        async with ClientSession(headers={"X-Assis": "1", "X-Remote-User-Display-Name": "Ana"}) as http:
            async def api(rota, status=200, /, **d):
                async with http.post(f"{url}/api/{rota}", json=d) as r:
                    j = await r.json()
                    while r.status == 200 and "job" in j:
                        async with http.post(f"{url}/api/job", json={"id": j["job"]}) as r2:
                            j, st = await r2.json(), r2.status
                            if st != 200:
                                assert st == status, (rota, st, j)
                                return j
                    assert r.status == status, (rota, d, r.status, j)
                    return j

            async def baixar(paths):
                async with http.get(f"{url}/api/baixar/{(await api('ticket', paths=paths))['id']}") as r:
                    return r, await r.read()
            conf = "homeassistant/configuration.yaml"

            # idioma: inglês de fábrica
            ok((await api("state"))["settings"]["lang"] == "en" and (await api("read", path=conf))["warn"]["label"] == "Essential", "inglês de fábrica")
            ok((await api("list", 404, path="etc"))["error"].startswith("This folder"), "erro em inglês")
            ok((await api("check", path="x.yaml", text="a: 1\n b: 2"))["problems"][0]["msg"].startswith("Colon"), "conferência em inglês")
            ok((await api("settings", lang="xx"))["lang"] == "en" and (await api("settings", lang="pt"))["lang"] == "pt", "só idiomas que existem")
            ok((await api("list", 404, path="etc"))["error"].startswith("Esta pasta"), "erro em português")

            # acesso
            async with http.post(f"{url}/api/state", json={}, headers={"X-Assis": "0"}) as r:
                ok(r.status == 403, "sem cabeçalho não entra")
            async with http.get(f"{url}/") as r:
                ok("script-src 'self'" in r.headers["Content-Security-Policy"] and "__V__" not in await r.text(), "página")
            st = await api("state")
            ok(st["settings"]["protect"] and st["user"] == "Ana" and st["drive"], "estado")

            # proteção contra acesso total, ligada de fábrica
            ok([x["path"] for x in (await api("state"))["roots"]] == ["homeassistant"] and "ssl" in (await api("state"))["closed"], "só a pasta do Home Assistant")
            (ha / "atalho").symlink_to(base / "ssl")
            for rota, dados in (("list", {"path": "ssl"}), ("read", {"path": "ssl/privkey.pem"}), ("list", {"path": "homeassistant/atalho"}), ("save", {"path": "share/x.txt", "text": "a"}), ("ticket", {"paths": ["backup"]}),
                                ("search", {"path": "share", "q": "a"}), ("transfer", {"paths": ["homeassistant/www"], "dest": "share"}), ("create", {"dir": "addons", "name": "x"}), ("upload", {"dir": "media", "name": "x", "size": 1}), ("git/init", {"path": "share"})):
                await api(rota, 403, **dados)
            ok(True, "nada fora da pasta")
            await api("delete", paths=["homeassistant/atalho"])
            (ha / "luzes").mkdir()
            (ha / "luzes/sala.yaml").write_text("- a: !include ../extra/som.yaml\n")
            (ha / "extra").mkdir()
            (ha / "extra/som.yaml").write_text("a: 1\n")
            (ha / "extra/solto.yaml").write_text("a: 1\n")
            antes = (ha / "configuration.yaml").read_text()
            (ha / "configuration.yaml").write_text(antes + "\nlight: !include 'luzes/sala.yaml'\n# x: !include extra/solto.yaml\n")
            (ha / "dentro").symlink_to(ha / ".storage")
            for p in ("configuration.yaml", "secrets.yaml", ".storage", ".storage/core.config_entries", "dentro/core.config_entries", "home-assistant_v2.db", "custom_components", "customize.yaml", "themes", "luzes", "luzes/sala.yaml", "extra", "extra/som.yaml"):
                r = await api("delete", 403, paths=["homeassistant/" + p, "homeassistant/www"])
                assert r["need"] == "protected" and (ha / p).exists() and (ha / "www").exists(), p
                await api("delete", 403, paths=["homeassistant/" + p], permanent=True)
                await api("rename", 403, path="homeassistant/" + p, name="z")
                await api("transfer", 403, paths=["homeassistant/" + p], dest="homeassistant/www", move=True)
            ok(True, "o que o Home Assistant precisa não sai do lugar, nem por atalho ou inclusão")
            (ha / "www/themes").mkdir()
            await api("transfer", 403, paths=["homeassistant/www/themes"], dest="homeassistant", mode="replace")
            ok((ha / "themes/grafite.yaml").exists(), "pasta necessária não é substituída")
            it = {i["name"]: i for i in (await api("list", path="homeassistant"))["items"]}
            ok(it["configuration.yaml"].get("vital") and it["luzes"].get("vital") and "vital" not in it["www"], "a lista diz o que é protegido")
            await api("delete", paths=["homeassistant/extra/solto.yaml", "homeassistant/dentro", "homeassistant/www/themes"])
            ok(not (ha / "extra/solto.yaml").exists() and (ha / ".storage/core.config_entries").exists(), "o resto pode ser excluído")
            (ha / "configuration.yaml").write_text(antes)
            await api("delete", paths=["homeassistant/luzes", "homeassistant/extra"])
            await api("trash/purge", all=True)
            ok((await api("settings", 409, protect=False))["need"] == "confirm" and len((await api("state"))["roots"]) == 1, "desligar pede confirmação")
            await api("settings", protect=False, confirm=True)
            (base / "share/some.txt").write_text("a")
            await api("delete", paths=["share/some.txt"])
            await api("settings", protect=True)
            ok(not (await api("trash"))["items"] and not (await api("trash/purge", all=True)).get("x"), "a lixeira mostra só o que está acessível")
            await api("settings", protect=False, confirm=True)
            ok(len((await api("trash"))["items"]) == 1 and len((await api("state"))["roots"]) == 7, "desligada, tudo aparece")
            await api("trash/purge", all=True)

            # caminhos
            for ruim in ("../etc/passwd", "homeassistant/../../etc", "/etc/passwd", "", "homeassistant/\0", None, "etc"):
                await api("list", 404 if isinstance(ruim, str) and "\0" not in ruim else 400, path=ruim)
            (ha / "fora").symlink_to("/etc")
            (ha / "fora.txt").symlink_to("/etc/passwd")
            await api("list", 403, path="homeassistant/fora")
            await api("read", 403, path="homeassistant/fora.txt")
            await api("save", 403, path="homeassistant/fora/x.txt", text="a")
            _, z = await baixar(["homeassistant/fora", "homeassistant/fora.txt", "homeassistant/scenes.yaml"])
            ok(zipfile.ZipFile(io.BytesIO(z)).namelist() == ["scenes.yaml"], "zip não segue link para fora")
            await api("delete", paths=["homeassistant/fora", "homeassistant/fora.txt"])
            ok(Path("/etc/passwd").exists(), "apagar link não apaga o destino")
            for op, d in (("delete", {"paths": ["homeassistant"]}), ("rename", {"path": "homeassistant", "name": "x"}), ("transfer", {"paths": ["ssl"], "dest": "share", "move": True})):
                await api(op, 403, **d)
            ok(True, "pastas principais protegidas")

            # lista e avisos
            itens = {i["name"]: i for i in (await api("list", path="homeassistant"))["items"]}
            ok(itens["secrets.yaml"]["label"] == "Senhas" and itens[".storage"]["level"] == 3 and itens["home-assistant_v2.db"]["cat"] == "banco", "avisos na lista")
            ok("label" not in {i["name"]: i for i in (await api("list", path="ssl"))["items"]}["fullchain.pem"], "certificado público não é chave")

            # ler e salvar
            f = await api("read", path=conf)
            ok(f["view"] == "texto" and f["eol"] == "lf" and f["warn"]["label"] == "Essencial", "ler")
            novo = f["text"] + "\nlogger:\n  default: warning\n"
            s = await api("save", path=conf, text=novo, etag=f["etag"])
            ok(s["kept"] and (ha / "configuration.yaml").read_text() == novo, "salvar")
            ok((await api("save", 409, path=conf, text="x: 1", etag=f["etag"]))["need"] == "changed", "mudou no disco")
            ok((await api("save", 409, path=conf, text="a: 1\n b: 2", etag=s["etag"]))["line"] == 2, "YAML inválido")
            await api("save", path=conf, text="a: 1\n b: 2", etag=s["etag"], unchecked=True)
            v = (await api("versions", path=conf))["versions"]
            ok(len(v) == 2 and v[0]["user"] == "Ana" and (await api("version", id=v[1]["id"]))["text"] == f["text"], "versões")
            await api("version/restore", id=v[1]["id"])
            ok((ha / "configuration.yaml").read_text() == f["text"] and len((await api("versions", path=conf))["versions"]) == 3, "restaurar guarda a atual")
            os.chmod(ha / "scripts.yaml", 0o640)
            f2 = await api("read", path="homeassistant/scripts.yaml")
            await api("save", path="homeassistant/scripts.yaml", text=f2["text"], etag=f2["etag"], backup=False)
            ok((ha / "scripts.yaml").stat().st_mode & 0o777 == 0o640, "mantém permissões")
            await api("save", path="homeassistant/novo.txt", text="oi")
            await api("save", 409, path="homeassistant/novo.txt", text="oi")
            await api("settings", side=True)
            n = await api("read", path="homeassistant/novo.txt")
            await api("save", path="homeassistant/novo.txt", text="tchau", etag=n["etag"])
            ok([x.read_text() for x in ha.glob("novo.txt.*.bak")] == ["oi"], "cópia ao lado")
            await api("settings", side=False)

            # codificações
            (ha / "latin.txt").write_bytes("ação\r\nfim\r\n".encode("latin-1"))
            f = await api("read", path="homeassistant/latin.txt")
            ok((f["text"], f["enc"], f["eol"]) == ("ação\r\nfim\r\n", "latin-1", "crlf"), "latin-1")
            s = await api("save", path="homeassistant/latin.txt", text="ação!\nfim\n", etag=f["etag"], enc="latin-1", eol="crlf")
            ok((ha / "latin.txt").read_bytes() == "ação!\r\nfim\r\n".encode("latin-1"), "mantém codificação")
            ok((await api("save", 409, path="homeassistant/latin.txt", text="€", etag=s["etag"], enc="latin-1"))["need"] == "utf8", "pede UTF-8")
            ok((await api("read", path="homeassistant/home-assistant_v2.db"))["view"] == "binario", "binário")
            (ha / "grande.log").write_text("linha\n" * 1_000_000)
            ok((await api("read", path="homeassistant/grande.log"))["view"] == "fim", "arquivo grande")

            # criar, renomear, copiar, mover
            await api("create", dir="share", name="pasta", folder=True)
            await api("create", 409, dir="share", name="pasta", folder=True)
            for ruim in ("a/b", "..", "", ".assis-tmp-x"):
                await api("create", 400, dir="share", name=ruim)
            await api("rename", path="homeassistant/novo.txt", name="nota.txt")
            ok(len((await api("versions", path="homeassistant/nota.txt"))["versions"]) == 1, "histórico acompanha o nome")
            await api("transfer", paths=["homeassistant/nota.txt", "homeassistant/themes"], dest="share/pasta")
            ok((base / "share/pasta/themes/grafite.yaml").exists() and (ha / "nota.txt").exists(), "copiar")
            ok((await api("transfer", 409, paths=["homeassistant/nota.txt"], dest="share/pasta"))["need"] == "conflict", "conflito")
            await api("transfer", paths=["homeassistant/nota.txt"], dest="share/pasta", mode="keep")
            ok((base / "share/pasta/nota (2).txt").exists(), "manter os dois")
            await api("transfer", paths=["homeassistant/nota.txt"], dest="homeassistant")
            ok((ha / "nota (2).txt").exists(), "duplicar")
            await api("transfer", 400, paths=["share/pasta"], dest="share/pasta/themes")
            (base / "share/pasta/nota.txt").write_text("outra")
            await api("transfer", paths=["homeassistant/nota.txt"], dest="share/pasta", mode="replace", move=True)
            ok((base / "share/pasta/nota.txt").read_text() == "tchau" and not (ha / "nota.txt").exists(), "mover substituindo")
            ok(len((await api("versions", path="share/pasta/nota.txt"))["versions"]) == 2, "o substituído fica guardado")

            # lixeira
            await api("delete", paths=["share/pasta", "share/pasta/themes"])
            lix = (await api("trash"))["items"]
            ok(not (base / "share/pasta").exists() and lix[0]["name"] == "pasta" and lix[0]["user"] == "Ana", "lixeira")
            await api("trash/restore", id=lix[0]["id"])
            ok((base / "share/pasta/themes/grafite.yaml").exists() and len((await api("trash"))["items"]) == len(lix) - 1, "recuperar")
            await api("trash/purge", all=True)
            ok(not list((Path(t) / "data/lixeira").iterdir()), "esvaziar")
            await api("delete", paths=["homeassistant/grande.log"], permanent=True)
            ok(not (await api("trash"))["items"], "apagar de vez")

            # enviar em pedaços
            dados = os.urandom(300_000)
            u = await api("upload", dir="media", name="sub/filme.bin", size=len(dados))
            async def parte(i, a, b):
                async with http.put(f"{url}/api/upload/{i}/{a}", data=dados[a:b]) as r:
                    return r.status, await r.json()
            ok((await parte(u["id"], 0, 200_000))[1]["have"] == 200_000, "pedaço")
            ok((await parte(u["id"], 0, 200_000)) == (409, {"error": "Fora de ordem.", "have": 200_000}), "retoma de onde parou")
            await parte(u["id"], 200_000, 300_000)
            await api("upload/end", id=u["id"])
            ok((base / "media/sub/filme.bin").read_bytes() == dados, "envio completo")
            ok((await api("upload", 409, dir="media", name="sub/filme.bin", size=1))["need"] == "conflict", "envio repetido")
            u = await api("upload", dir="media", name="x.bin", size=5)
            await api("upload/end", 400, id=u["id"])
            ok(not list((base / "media").glob("x*")) and not list((base / "media").glob(".assis*")), "envio incompleto não deixa sobras")
            for ruim in ("../x", "a//b", "/etc/x"):
                await api("upload", 400, dir="media", name=ruim, size=1)

            # baixar e visualizar
            r, b = await baixar(["media/sub/filme.bin"])
            ok(b == dados and "attachment" in r.headers["Content-Disposition"], "baixar")
            r, b = await baixar(["homeassistant/themes", "homeassistant/scenes.yaml"])
            ok(set(zipfile.ZipFile(io.BytesIO(b)).namelist()) == {"themes/", "themes/grafite.yaml", "scenes.yaml"}, "baixar vários")
            ref = lambda p: base64.urlsafe_b64encode(json.dumps(p).encode()).decode().rstrip("=")
            async with http.get(f"{url}/api/ver/{ref('homeassistant/www/foto.png')}") as r:
                ok(r.status == 200 and "sandbox" in r.headers["Content-Security-Policy"], "ver imagem")
            async with http.get(f"{url}/api/ver/{ref('homeassistant/www/painel.html')}") as r:
                ok(r.status == 400, "HTML não abre dentro do Home Assistant")

            # zip
            z = await api("zip", dir="share", name="tudo", paths=["share/pasta"])
            ok((await api("unzip", path=z["path"]))["path"] == "share/tudo" and (base / "share/tudo/pasta/nota.txt").read_text() == "tchau", "compactar e extrair")
            with zipfile.ZipFile(base / "share/mau.zip", "w") as f:
                f.writestr("../../fugiu.txt", "x")
            await api("unzip", 400, path="share/mau.zip")
            with tarfile.open(base / "share/mau.tar", "w") as f:
                i = tarfile.TarInfo("link")
                i.type, i.linkname = tarfile.SYMTYPE, "/etc"
                f.addfile(i)
            await api("unzip", 400, path="share/mau.tar")
            ok(not (base / "fugiu.txt").exists() and not (Path(t) / "fugiu.txt").exists() and not (base / "share/mau").exists() and not list((base / "share").glob(".assis*")), "pacote malicioso")

            # busca
            b = await api("search", path="homeassistant", q="varanda", content=True)
            ok({x["path"] for x in b["items"]} == {"homeassistant/automations.yaml", "homeassistant/customize.yaml"} and b["items"][0]["lines"][0]["n"] == 2, "busca no conteúdo")
            ok(len((await api("search", path="homeassistant", q="*.yaml"))["items"]) == 7, "busca por nome")
            ok(not (await api("search", path="homeassistant", q="refresh-1", content=True))["items"], "ocultos ficam fora da busca")

            # Git
            await api("git/init", path="homeassistant")
            st = await api("git/status", repo="homeassistant")
            nomes = [c["path"] for c in st["changes"]]
            ok("configuration.yaml" in nomes and not {"secrets.yaml", ".storage/", "home-assistant_v2.db", "home-assistant.log"} & set(nomes), "segredos fora do Git")
            await api("git/commit", 400, repo="homeassistant", paths=[], msg="x")
            await api("git/commit", repo="homeassistant", paths=nomes, msg="Primeira versão")
            f = await api("read", path=conf)
            await api("save", path=conf, text=f["text"] + "# fim\n", etag=f["etag"])
            await api("create", dir="homeassistant", name="com espaço é.txt")
            (ha / "scenes.yaml").unlink()
            st = await api("git/status", repo="homeassistant")
            ok({c["path"]: c["st"] for c in st["changes"]} == {"configuration.yaml": "mudou", "com espaço é.txt": "novo", "scenes.yaml": "apagado"} and st["branch"] == "main", "mudanças")
            df = await api("git/diff", repo="homeassistant", path="configuration.yaml")
            ok(df["after"] == df["before"] + "# fim\n", "comparar")
            await api("git/commit", repo="homeassistant", paths=["com espaço é.txt", "scenes.yaml"], msg="Só dois")
            st = await api("git/status", repo="homeassistant")
            ok([c["path"] for c in st["changes"]] == ["configuration.yaml"] and st["log"][0]["user"] == "Ana" and len(st["log"]) == 2, "grava só o marcado")
            fs = (await api("git/show", repo="homeassistant", commit=st["log"][0]["id"]))["files"]
            ok({x["st"] for x in fs} == {"novo", "apagado"}, "arquivos do commit")
            await api("git/restore", repo="homeassistant", path="scenes.yaml", commit=st["log"][1]["id"])
            ok((ha / "scenes.yaml").read_text() == "[]\n", "recuperar do Git")
            await api("git/restore", repo="homeassistant", path="configuration.yaml")
            ok((ha / "configuration.yaml").read_text() == f["text"], "desfazer mudança")
            for ruim in ("--output=/tmp/x", "HEAD; id", "../x"):
                await api("git/show", 400, repo="homeassistant", commit=ruim)
            ok(len((await api("versions", path=conf))["commits"]) == 1, "commits no histórico do arquivo")

            # Google Drive
            ok(await api("drive") == {"found": True, "on": False}, "Drive espera a pessoa ligar")
            await api("drive/send", 403, paths=["ssl/privkey.pem"])
            await api("settings", drive=True)
            g = await api("drive")
            ok(g["items"][0]["name"] == "Home Assistant" and g["items"][0]["ha"] and g["quota"]["total"], "Drive")
            await api("drive/trash", 400, acc="abc", id=g["items"][0]["id"])
            simular.ESTADO["cai"] = 1
            grande = os.urandom(9_000_000)
            (base / "share/grande.bin").write_bytes(grande)
            await api("drive/send", acc="abc", paths=["share/grande.bin", "share/pasta"])
            minha = next(i for i in (await api("drive"))["items"] if i["mine"])
            its = {i["name"]: i for i in (await api("drive", folder=minha["id"]))["items"]}
            ok(set(its) == {"grande.bin", "pasta.zip"}, "enviar ao Drive, com queda no meio")
            await api("drive/get", 409, acc="abc", id=its["grande.bin"]["id"], dest="share")
            await api("drive/get", acc="abc", id=its["grande.bin"]["id"], dest="media")
            ok((base / "media/grande.bin").read_bytes() == grande, "trazer do Drive")
            await api("drive/trash", acc="abc", id=its["pasta.zip"]["id"])
            ok(len((await api("drive", folder=minha["id"]))["items"]) == 1, "apagar no Drive")

            # Home Assistant
            ok((await api("ha/check"))["ok"] and "light.varanda" in dict((await api("ha/words"))["entities"]), "Home Assistant")
            ok((await api("system", sidebar=True))["sidebar"], "barra lateral")
            ok(any(x["act"] == "editou" for x in (await api("log"))["items"]), "atividade")
            await api("settings", lang="en")
            atos = [x["act"] for x in (await api("log"))["items"]]
            ok("edited" in atos and not {"editou", "criou", "apagou", "moveu"} & set(atos) and (await api("versions", path=conf))["versions"][0]["why"] == "before restoring", "o que já estava gravado aparece no idioma escolhido")
            falta = [x["act"] for x in app.Store(Path(t) / "data").q("SELECT DISTINCT act FROM log") if x["act"] not in app.idioma.SAVED]
            ok(not falta, f"atividade sem tradução: {falta}")

            # Supervisor pelo socket do app; sem socket, vai pela rede
            async def info(q):
                return web.json_response({"host": q.host, "chave": q.headers.get("Authorization", "")})
            site = web.Application()
            site.router.add_get("/info", info)
            corre = web.AppRunner(site)
            await corre.setup()
            await web.UnixSite(corre, f"{t}/s.sock").start()
            app.SOCKET, app.SUPERVISOR, antes_ = f"{t}/s.sock", "http://supervisor", app.SUPERVISOR
            async with ClientSession(connector=app.supervisor_connector()) as sup:
                st, j = await app.ask({"sup": sup}, "GET", "/info")
            ok(st == 200 and j["host"] == "supervisor" and j["chave"].startswith("Bearer"), "fala pelo socket")
            app.SOCKET = f"{t}/nao-existe"
            ok(app.supervisor_connector() is None, "sem socket, usa a rede")
            app.SOCKET, app.SUPERVISOR = "", antes_
            await corre.cleanup()

            # limpeza
            app_store = app.Store(Path(t) / "data2")
            (base / "share/v.txt").write_text("1")
            app_store.keep("share/v.txt", base / "share/v.txt", "", "")
            app_store.q("UPDATE versions SET time=?", time.time() - 86400 * 400)
            for b in app_store.blobs.glob("*/*"):
                os.utime(b, (0, 0))
            app_store.clean()
            ok(not list(app_store.blobs.glob("*/*")), "versões antigas saem")
            sobra = app_store.temp_new(base / "share")
            sobra.write_text("x")
            app.Store(Path(t) / "data2")
            ok(not sobra.exists(), "sobras de uma queda somem ao reiniciar")
        await run.cleanup()
    print(f"{N} verificações passaram")


asyncio.run(main())
