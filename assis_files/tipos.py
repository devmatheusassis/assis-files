"""Que arquivo é este, que cuidado ele pede e se o conteúdo está bem escrito."""
import ast
import json
import re
import tomllib
import warnings
import xml.etree.ElementTree as ET

import yaml

CATS = {
    "imagem": "png jpg jpeg gif webp bmp ico avif svg", "audio": "mp3 wav ogg m4a flac aac opus", "video": "mp4 webm mkv mov avi m4v ts",
    "pdf": "pdf", "pacote": "zip tar gz tgz bz2 xz 7z rar", "banco": "db sqlite sqlite3 db-wal db-shm",
    "codigo": "py js mjs cjs jsx tsx css scss html htm sh bash zsh c h cpp hpp ino sql jinja jinja2 j2 php lua go rs",
    "config": "yaml yml json toml ini cfg conf env xml properties", "texto": "txt md log csv tsv markdown",
    "chave": "pem key crt cer p12 pfx",
}
EXT = {e: c for c, es in CATS.items() for e in es.split()}
PACKS = (".zip", ".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz")


def cat(name, is_dir=False):
    if is_dir:
        return "pasta"
    n = name.lower()
    return EXT.get(n.rsplit(".", 1)[-1], "arquivo") if "." in n else "codigo" if n in ("dockerfile", "makefile") else "arquivo"


# (padrão do caminho, nível, etiqueta, aviso, abre travado). O primeiro que servir vale. Nível: 1 informação, 2 cuidado, 3 perigo.
RULES = [(re.compile(p, re.I), *r) for p, *r in [
    (r"^homeassistant/\.storage(/|$)", 3, "Interno do HA",
     "Dados internos do Home Assistant: usuários, integrações, painéis. Ele regrava estes arquivos sozinho, e um erro aqui pode impedir a inicialização. Mude pela tela do Home Assistant sempre que der.", True),
    (r"^homeassistant/\.cloud(/|$)", 3, "Interno do HA", "Dados de acesso ao Home Assistant Cloud. Não mude à mão nem compartilhe.", True),
    (r"(^|/)\.git(/|$)", 3, "Interno do Git", "Dados do controle de versão. Mudar aqui pode estragar o histórico.", True),
    (r"\.(db|sqlite3?)(-wal|-shm)?$", 3, "Banco de dados",
     "Banco de dados, provavelmente em uso. Não mude nem apague com o Home Assistant ligado. Uma cópia baixada agora pode sair incompleta.", True),
    (r"(^|/)secrets\.ya?ml$", 2, "Senhas", "Guarda senhas e chaves. Não compartilhe nem mostre em prints.", False),
    (r"^ssl/.*key|\.(key|p12|pfx)$|(^|/)id_(rsa|ed25519|ecdsa)$", 3, "Chave privada",
     "Chave privada. Quem tiver este conteúdo pode se passar pelo seu servidor. Não compartilhe.", True),
    (r"(^|/)\.env(\.|$)", 2, "Senhas", "Costuma guardar senhas e chaves. Não compartilhe.", False),
    (r"^homeassistant/configuration\.ya?ml$", 2, "Essencial",
     "Arquivo principal do Home Assistant. Um erro aqui pode impedir a inicialização. Verifique a configuração antes de reiniciar.", False),
    (r"^homeassistant/(automations|scripts|scenes)\.ya?ml$", 2, "Usado pela tela",
     "O editor visual do Home Assistant também grava aqui e remove comentários. Não edite nos dois lugares ao mesmo tempo.", False),
    (r"^homeassistant/custom_components/", 2, "Integração", "Código de uma integração. Uma atualização, pelo HACS por exemplo, apaga o que você mudar.", False),
    (r"^homeassistant/www/community/", 2, "Do HACS", "Arquivo instalado pelo HACS. Uma atualização apaga o que você mudar.", False),
    (r"^homeassistant/home-assistant\.log", 1, "Registro", "Registro do Home Assistant, regravado o tempo todo.", True),
    (r"\.log(\.\d+)?$", 1, "Registro", "Registro gravado por um programa. Suas mudanças podem sumir.", False),
    (r"^homeassistant/\.(HA_VERSION|ha_run\.lock|uuid)$", 3, "Interno do HA", "Controle interno do Home Assistant. Não mude à mão.", True),
    (r"^backup/.*\.tar$", 2, "Backup", "Backup do Home Assistant. Se apagar, não dá para restaurar o sistema por ele.", False),
    (r"^addon_configs/.", 1, "De um app", "Pertence a um app. Pode ser preciso reiniciar o app para a mudança valer.", False),
    (r"^homeassistant/www/", 1, "Público", "Tudo em www pode ser aberto por quem souber o endereço, sem senha. Não guarde nada particular aqui.", False),
    (r"\.(sh|bash|py)$", 1, "Programa", "Este arquivo pode ser executado. Confira a origem antes de usar.", False),
]]
# para a pasta em si, só avisos de quem é interno
DIR_RULES = {"Interno do HA", "Interno do Git"}


def warn(vpath, is_dir=False):
    for rx, level, label, msg, locked in RULES:
        if rx.search(vpath) and (not is_dir or label in DIR_RULES):
            return {"level": level, "label": label, "msg": msg, "locked": locked}
    return None


# ---------- leitura de texto ----------
def decode(raw):
    """(texto, codificação) ou None se não for texto."""
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return raw.decode("utf-16"), "utf-16"
        except UnicodeDecodeError:
            return None
    if b"\0" in raw:
        return None
    try:
        return (raw[3:].decode("utf-8"), "utf-8-sig") if raw.startswith(b"\xef\xbb\xbf") else (raw.decode("utf-8"), "utf-8")
    except UnicodeDecodeError:
        pass
    odd = sum(b < 9 or 13 < b < 32 or 127 <= b < 160 for b in raw)
    return None if odd > len(raw) * 0.01 else (raw.decode("latin-1"), "latin-1")


def eol(text):
    crlf, lf = text.count("\r\n"), text.count("\n")
    return "lf" if not crlf else "crlf" if crlf == lf else "misto"


# ---------- validação ----------
Loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
YAML_PT = [
    (r"mapping values are not allowed", "Dois-pontos fora do lugar. Confira o alinhamento ou ponha o texto entre aspas."),
    (r"found character that cannot start", "Caractere que não pode começar um valor. Use aspas."),
    (r"did not find expected key|expected <block end>|expected '?<?block end", "Alinhamento errado: esta linha não combina com as de cima."),
    (r"could not find expected ':'", "Faltam os dois-pontos depois do nome."),
    (r"did not find expected '-' indicator", "Lista desalinhada."),
    (r"found unexpected end of stream|quoted scalar", "Aspas abertas e não fechadas."),
    (r"found undefined alias", "Usa uma referência (*) que não existe."),
    (r"flow (sequence|mapping)", "Faltou fechar colchete ou chave, ou falta uma vírgula."),
]


def _yaml(text):
    out, seen = [], set()
    try:
        for root in yaml.compose_all(text, Loader):
            todo = [root] if root else []
            while todo:
                node = todo.pop()
                if id(node) in seen:
                    continue
                seen.add(id(node))
                if isinstance(node, yaml.MappingNode):
                    keys = {}
                    for k, v in node.value:
                        if isinstance(k, yaml.ScalarNode) and k.value != "<<":
                            if k.value in keys:
                                out.append({"line": k.start_mark.line + 1, "col": k.start_mark.column + 1, "sev": "warning",
                                            "msg": f"“{k.value}” já aparece na linha {keys[k.value]}. Só a última vale."})
                            keys[k.value] = k.start_mark.line + 1
                        todo += [k, v]
                elif isinstance(node, yaml.SequenceNode):
                    todo += node.value
    except yaml.MarkedYAMLError as e:
        m = e.problem_mark or e.context_mark
        full = f"{e.context or ''} {e.problem or ''}"
        msg = next((pt for rx, pt in YAML_PT if re.search(rx, full)), f"YAML inválido: {e.problem}")
        if m and "\t" in text.split("\n")[m.line][:m.column + 1]:
            msg = "Há uma tabulação. O YAML só aceita espaços no começo da linha."
        out.append({"line": m.line + 1 if m else 1, "col": m.column + 1 if m else 1, "sev": "error", "msg": msg})
    except yaml.YAMLError:
        out.append({"line": 1, "col": 1, "sev": "error", "msg": "Há um caractere que o YAML não aceita."})
    return out


def check(path, text):
    """Lista de problemas: line, col, sev (error ou warning) e msg."""
    n = path.lower()
    err = lambda line, col, msg: [{"line": line or 1, "col": max(1, col or 1), "sev": "error", "msg": msg}]
    if not text.strip() or len(text) > 2_000_000:
        return []
    try:
        if n.endswith((".yaml", ".yml")):
            return _yaml(text)
        if n.endswith((".json", ".webmanifest", ".geojson")) or "/.storage/" in n:
            json.loads(text)
        elif n.endswith(".py"):
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                ast.parse(text)
        elif n.endswith(".toml"):
            tomllib.loads(text)
        elif n.endswith((".xml", ".svg")):
            ET.fromstring(text.encode())
    except json.JSONDecodeError as e:
        pt = {"Expecting property name": "Falta um nome entre aspas ou sobrou uma vírgula", "Expecting ',' delimiter": "Falta uma vírgula",
              "Expecting ':' delimiter": "Faltam os dois-pontos", "Expecting value": "Falta um valor", "Extra data": "Há conteúdo sobrando depois do fim",
              "Unterminated string": "Aspas abertas e não fechadas", "Illegal trailing comma": "Vírgula sobrando no fim"}
        return err(e.lineno, e.colno, next((v for k, v in pt.items() if e.msg.startswith(k)), f"JSON inválido: {e.msg}") + ".")
    except ET.ParseError as e:
        return err(e.position[0], e.position[1] + 1, "XML inválido: marcação aberta, fechada ou escrita errado.")
    except SyntaxError as e:
        return err(e.lineno, e.offset, f"Python inválido: {e.msg}.")
    except tomllib.TOMLDecodeError as e:
        m = re.search(r"line (\d+), column (\d+)", str(e))
        return err(int(m[1]) if m else 1, int(m[2]) if m else 1, f"TOML inválido: {str(e).split(' (at')[0]}.")
    except (RecursionError, ValueError, MemoryError):
        return err(1, 1, "Não foi possível conferir este arquivo.")
    return []
