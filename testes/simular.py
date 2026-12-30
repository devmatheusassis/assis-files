"""Roda o Assis Files sem Home Assistant: pastas, Supervisor e Google Drive de mentira. Uso: python testes/simular.py [porta]"""
import asyncio
import json
import os
import re
import sqlite3
import struct
import sys
import tempfile
import time
import zlib
from pathlib import Path

from aiohttp import web

AQUI = Path(__file__).parent
TOKENS = {"velho": "refresh-1"}
DRIVE = {}      # id -> {meta, dados}
ENVIOS = {}
ESTADO = {"sidebar": False, "valido": True, "cai": 0, "recargas": 0}


def png(w, h, cor):
    linha = b"\0" + bytes(cor) * w
    bloco = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    return b"\x89PNG\r\n\x1a\n" + bloco(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + bloco(b"IDAT", zlib.compress(linha * h)) + bloco(b"IEND", b"")


def montar(base):
    base = Path(base)
    ha = base / "homeassistant"
    arq = {
        "configuration.yaml": "# Configuração principal\ndefault_config:\n\nhomeassistant:\n  name: Casa de Teste\n  unit_system: metric\n  time_zone: America/Sao_Paulo\n  customize: !include customize.yaml\n\n"
                              "frontend:\n  themes: !include_dir_merge_named themes\n\nautomation: !include automations.yaml\nscript: !include scripts.yaml\nscene: !include scenes.yaml\n\n"
                              "recorder:\n  purge_keep_days: 14\n  exclude:\n    domains:\n      - camera\n      - update\n\nmqtt:\n  sensor:\n    - name: Caixa d'água\n      state_topic: casa/caixa/nivel\n"
                              "      unit_of_measurement: \"%\"\n      value_template: \"{{ value_json.nivel | round(0) }}\"\n",
        "automations.yaml": "- id: '1700000000001'\n  alias: Luz da varanda ao anoitecer\n  triggers:\n    - trigger: sun\n      event: sunset\n  actions:\n    - action: light.turn_on\n      target:\n        entity_id: light.varanda\n",
        "scripts.yaml": "boa_noite:\n  alias: Boa noite\n  sequence:\n    - action: light.turn_off\n      target:\n        entity_id: all\n", "scenes.yaml": "[]\n", "customize.yaml": "light.varanda:\n  friendly_name: Varanda\n",
        "secrets.yaml": "wifi_senha: trocar123\nmqtt_senha: exemplo\n", ".HA_VERSION": "2026.12.4", "home-assistant.log": "".join(f"2026-12-29 10:{i % 60:02}:00.000 INFO (MainThread) [homeassistant.core] Linha {i}\n" for i in range(400)),
        "themes/grafite.yaml": "grafite:\n  primary-color: '#f5a623'\n  card-background-color: '#1a1b1d'\n", "www/painel.html": "<h1>Painel</h1><script>alert(1)</script>\n", "www/desenho.svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><circle cx='5' cy='5' r='4' fill='orange'/></svg>",
        "custom_components/exemplo/__init__.py": "\"\"\"Exemplo.\"\"\"\n\n\nasync def async_setup(hass, config):\n    return True\n", "custom_components/exemplo/manifest.json": "{\n  \"domain\": \"exemplo\",\n  \"version\": \"1.0.0\"\n}\n",
        "python_scripts/contas.py": "total = 1 + 1\n",
        ".storage/core.config_entries": json.dumps({"data": {"entries": [{"entry_id": "abc", "domain": "google_drive", "title": "casa@exemplo.com", "disabled_by": None, "data": {
            "auth_implementation": "cred1", "token": {"access_token": "vencido", "refresh_token": "refresh-1", "expires_at": time.time() - 10}}}]}}),
        ".storage/application_credentials": json.dumps({"data": {"items": [{"id": "cred1", "domain": "google_drive", "client_id": "cid", "client_secret": "seg"}]}}),
    }
    for n, t in arq.items():
        p = ha / n
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(t)
    (ha / "www/foto.png").write_bytes(png(320, 200, (245, 166, 35)))
    sqlite3.connect(ha / "home-assistant_v2.db").execute("create table states(id)").connection.close()
    for d in ("addons", "addon_configs/a0d7b954_nodered", "backup", "media/musicas", "share", "ssl"):
        (base / d).mkdir(parents=True, exist_ok=True)
    (base / "addon_configs/a0d7b954_nodered/settings.js").write_text("module.exports = {\n  uiPort: 1880,\n};\n")
    (base / "ssl/fullchain.pem").write_text("-----BEGIN CERTIFICATE-----\nteste\n")
    (base / "ssl/privkey.pem").write_text("chave de teste\n")
    (base / "backup/Automatic_backup_2026.12.4.tar").write_bytes(b"\0" * 3_000_000)
    velho = time.time() - 86400 * 3
    for p in base.rglob("*"):
        os.utime(p, (velho, velho))


def supervisor():
    r = web.RouteTableDef()

    @r.get("/addons/self/info")
    async def eu(q):
        return web.json_response({"result": "ok", "data": {"ingress_panel": ESTADO["sidebar"]}})

    @r.post("/addons/self/options")
    async def opcoes(q):
        ESTADO["sidebar"] = (await q.json())["ingress_panel"]
        return web.json_response({"result": "ok"})

    @r.get("/core/api/states")
    async def estados(q):
        nomes = {"light.varanda": "Varanda", "light.sala": "Sala", "light.cozinha": "Cozinha", "switch.bomba": "Bomba da piscina", "sensor.temperatura_sala": "Temperatura da sala"}
        return web.json_response([{"entity_id": k, "attributes": {"friendly_name": v}} for k, v in nomes.items()])

    @r.get("/core/api/services")
    async def acoes(q):
        return web.json_response([{"domain": "light", "services": {"turn_on": {}, "turn_off": {}, "toggle": {}}}, {"domain": "switch", "services": {"turn_on": {}}}])

    @r.post("/core/api/config/core/check_config")
    async def verificar(q):
        await asyncio.sleep(1.6)
        return web.json_response({"result": "valid", "errors": None, "warnings": None} if ESTADO["valido"] else {"result": "invalid", "errors": "Integration error: mqtt - não encontrada", "warnings": None})

    @r.post("/core/api/services/homeassistant/reload_all")
    async def recarregar(q):
        ESTADO["recargas"] += 1
        return web.json_response([])
    return r


def google():
    r = web.RouteTableDef()
    novo = lambda: f"id{len(DRIVE) + 1}"

    def entra(q):
        if q.headers.get("Authorization") != "Bearer novo":
            raise web.HTTPUnauthorized(text='{"error":{"message":"token"}}', content_type="application/json")

    def por(nome, tipo, pai, dados=b"", **k):
        i = novo()
        DRIVE[i] = {"meta": {"id": i, "name": nome, "mimeType": tipo, "parents": [pai or "root"], "size": str(len(dados)), "modifiedTime": "2026-12-20T03:00:00Z", **k}, "dados": dados}
        return i
    pasta = por("Home Assistant", "application/vnd.google-apps.folder", "root", properties={"home_assistant": "root"})
    por("Automatic_backup_2026.12.4.tar", "application/x-tar", pasta, b"\0" * 1000, properties={"home_assistant": "backup"})

    @r.post("/token")
    async def token(q):
        d = await q.post()
        if d.get("refresh_token") != "refresh-1" or d.get("client_secret") != "seg":
            return web.json_response({"error": "invalid_grant"}, status=400)
        return web.json_response({"access_token": "novo", "expires_in": 3600})

    @r.get("/drive/v3/files")
    async def lista(q):
        entra(q)
        busca = q.query["q"]
        assert "trashed=false" in busca
        m = re.match(r"'([\w-]+)' in parents", busca)
        ok = (lambda x: m[1] in x["parents"]) if m else (lambda x: x.get("appProperties", {}).get("assis_files") == "root")
        return web.json_response({"files": [x["meta"] for x in DRIVE.values() if not x["meta"].get("trashed") and ok(x["meta"])]})

    @r.get("/drive/v3/about")
    async def cota(q):
        entra(q)
        return web.json_response({"storageQuota": {"usage": "5300000000", "limit": "16106127360"}})

    @r.post("/drive/v3/files")
    async def criar(q):
        entra(q)
        d = await q.json()
        return web.json_response({"id": por(d["name"], d["mimeType"], d["parents"][0], appProperties=d.get("appProperties", {}))})

    @r.get("/drive/v3/files/{id}")
    async def pegar(q):
        entra(q)
        x = DRIVE.get(q.match_info["id"])
        if not x:
            return web.json_response({"error": {"message": "não"}}, status=404)
        return web.Response(body=x["dados"]) if q.query.get("alt") == "media" else web.json_response(x["meta"])

    @r.patch("/drive/v3/files/{id}")
    async def mudar(q):
        entra(q)
        DRIVE[q.match_info["id"]]["meta"].update(await q.json())
        return web.json_response({"id": q.match_info["id"]})

    @r.post("/upload/drive/v3/files")
    async def iniciar(q):
        entra(q)
        d, i = await q.json(), f"e{len(ENVIOS)}"
        ENVIOS[i] = {"d": d, "buf": bytearray(), "total": int(q.headers["X-Upload-Content-Length"])}
        return web.json_response({}, headers={"Location": f"http://{q.host}/envio/{i}"})

    @r.put("/envio/{id}")
    async def pedaco(q):
        e, cr = ENVIOS[q.match_info["id"]], q.headers["Content-Range"]
        dados = await q.read()
        m = re.match(r"bytes (\d+)-", cr)
        if m:
            if ESTADO["cai"]:
                ESTADO["cai"] -= 1
                return web.Response(status=503)
            assert int(m[1]) == len(e["buf"]), "pedaço fora de ordem"
            e["buf"] += dados
        if len(e["buf"]) == e["total"]:
            por(e["d"]["name"], "application/octet-stream", e["d"]["parents"][0], bytes(e["buf"]))
            return web.json_response({"id": "x"})
        return web.Response(status=308, headers={"Range": f"bytes=0-{len(e['buf']) - 1}"} if e["buf"] else {})
    return r


async def servir(rotas, porta=0):
    app = web.Application(client_max_size=50_000_000)
    app.add_routes(rotas)
    run = web.AppRunner(app)
    await run.setup()
    s = web.TCPSite(run, "127.0.0.1", porta)
    await s.start()
    return run, run.addresses[0][1]


async def ligar(pasta, porta=0):
    """Sobe tudo e devolve (módulo do app, porta)."""
    base = Path(pasta) / "ha"
    montar(base)
    _, sup = await servir(supervisor())
    _, goo = await servir(google())
    os.environ.update(AF_DEV="1", AF_DATA=str(Path(pasta) / "data"), AF_BASE=str(base), AF_SUPERVISOR=f"http://127.0.0.1:{sup}", AF_GOOGLE=f"http://127.0.0.1:{goo}", AF_GOOGLE_TOKEN=f"http://127.0.0.1:{goo}/token")
    sys.path.insert(0, str(AQUI.parent / "assis_files"))
    import app
    run = web.AppRunner(app.make(), access_log=None)
    await run.setup()
    await web.TCPSite(run, "127.0.0.1", porta).start()
    return app, run


async def main():
    with tempfile.TemporaryDirectory() as t:
        porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
        await ligar(t, porta)
        print(f"http://localhost:{porta}  (pastas em {t})", flush=True)
        await asyncio.Event().wait()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
