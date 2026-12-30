"""Que arquivo é este, que cuidado ele pede e se o conteúdo está bem escrito."""
import ast
import json
import re
import tomllib
import warnings
import xml.etree.ElementTree as ET

import yaml

from idioma import L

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
    (r"^homeassistant/\.storage(/|$)", 3, ("Interno do HA", "HA internal"),
     ("Dados internos do Home Assistant: usuários, integrações, painéis. Ele regrava estes arquivos sozinho, e um erro aqui pode impedir a inicialização. Mude pela tela do Home Assistant sempre que der.", "Home Assistant internal data: users, integrations, dashboards. It rewrites these files on its own, and a mistake here can stop it from starting. Change it in the Home Assistant interface whenever you can."), True),
    (r"^homeassistant/\.cloud(/|$)", 3, ("Interno do HA", "HA internal"), ("Dados de acesso ao Home Assistant Cloud. Não mude à mão nem compartilhe.", "Home Assistant Cloud access data. Don’t edit it by hand or share it."), True),
    (r"(^|/)\.git(/|$)", 3, ("Interno do Git", "Git internal"), ("Dados do controle de versão. Mudar aqui pode estragar o histórico.", "Version control data. Changing it can break the history."), True),
    (r"\.(db|sqlite3?)(-wal|-shm)?$", 3, ("Banco de dados", "Database"),
     ("Banco de dados, provavelmente em uso. Não mude nem apague com o Home Assistant ligado. Uma cópia baixada agora pode sair incompleta.", "Database, probably in use. Don’t change or delete it while Home Assistant is running. A copy downloaded now may be incomplete."), True),
    (r"(^|/)secrets\.ya?ml$", 2, ("Senhas", "Passwords"), ("Guarda senhas e chaves. Não compartilhe nem mostre em prints.", "Holds passwords and keys. Don’t share it or show it in screenshots."), False),
    (r"^ssl/.*key|\.(key|p12|pfx)$|(^|/)id_(rsa|ed25519|ecdsa)$", 3, ("Chave privada", "Private key"),
     ("Chave privada. Quem tiver este conteúdo pode se passar pelo seu servidor. Não compartilhe.", "Private key. Anyone with this content can impersonate your server. Don’t share it."), True),
    (r"(^|/)\.env(\.|$)", 2, ("Senhas", "Passwords"), ("Costuma guardar senhas e chaves. Não compartilhe.", "Usually holds passwords and keys. Don’t share it."), False),
    (r"^homeassistant/configuration\.ya?ml$", 2, ("Essencial", "Essential"),
     ("Arquivo principal do Home Assistant. Um erro aqui pode impedir a inicialização. Verifique a configuração antes de reiniciar.", "Home Assistant’s main file. A mistake here can stop it from starting. Check the configuration before restarting."), False),
    (r"^homeassistant/(automations|scripts|scenes)\.ya?ml$", 2, ("Usado pela tela", "Used by the UI"),
     ("O editor visual do Home Assistant também grava aqui e remove comentários. Não edite nos dois lugares ao mesmo tempo.", "Home Assistant’s visual editor also writes here and removes comments. Don’t edit in both places at the same time."), False),
    (r"^homeassistant/custom_components/", 2, ("Integração", "Integration"), ("Código de uma integração. Uma atualização, pelo HACS por exemplo, apaga o que você mudar.", "Integration code. An update, through HACS for example, erases your changes."), False),
    (r"^homeassistant/www/community/", 2, ("Do HACS", "From HACS"), ("Arquivo instalado pelo HACS. Uma atualização apaga o que você mudar.", "File installed by HACS. An update erases your changes."), False),
    (r"^homeassistant/home-assistant\.log", 1, ("Registro", "Log"), ("Registro do Home Assistant, regravado o tempo todo.", "Home Assistant log, rewritten all the time."), True),
    (r"\.log(\.\d+)?$", 1, ("Registro", "Log"), ("Registro gravado por um programa. Suas mudanças podem sumir.", "Log written by a program. Your changes may disappear."), False),
    (r"^homeassistant/\.(HA_VERSION|ha_run\.lock|uuid)$", 3, ("Interno do HA", "HA internal"), ("Controle interno do Home Assistant. Não mude à mão.", "Home Assistant internal control file. Don’t edit it by hand."), True),
    (r"^backup/.*\.tar$", 2, ("Backup", "Backup"), ("Backup do Home Assistant. Se apagar, não dá para restaurar o sistema por ele.", "Home Assistant backup. If you delete it, you can’t restore the system from it."), False),
    (r"^addon_configs/.", 1, ("De um app", "From an app"), ("Pertence a um app. Pode ser preciso reiniciar o app para a mudança valer.", "Belongs to an app. You may need to restart the app to apply changes."), False),
    (r"^homeassistant/www/", 1, ("Público", "Public"), ("Tudo em www pode ser aberto por quem souber o endereço, sem senha. Não guarde nada particular aqui.", "Anything in www can be opened by whoever knows the address, without a password. Don’t keep anything private here."), False),
    (r"\.(sh|bash|py)$", 1, ("Programa", "Program"), ("Este arquivo pode ser executado. Confira a origem antes de usar.", "This file can be executed. Check where it came from before using it."), False),
]]
# para a pasta em si, só avisos de quem é interno
DIR_RULES = {"Interno do HA", "Interno do Git"}
# rascunhos destes arquivos não ficam no navegador, e o Git pede confirmação
SECRET = {"Senhas", "Chave privada", "Interno do HA"}


def warn(vpath, is_dir=False):
    for rx, level, label, msg, locked in RULES:
        if rx.search(vpath) and (not is_dir or label[0] in DIR_RULES):
            return {"level": level, "label": L(*label), "msg": L(*msg), "locked": locked, "secret": label[0] in SECRET}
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
YAML_SAYS = [
    (r"mapping values are not allowed", ("Dois-pontos fora do lugar. Confira o alinhamento ou ponha o texto entre aspas.", "Colon in the wrong place. Check the indentation or put the text in quotes.")),
    (r"found character that cannot start", ("Caractere que não pode começar um valor. Use aspas.", "A value can’t start with this character. Use quotes.")),
    (r"did not find expected key|expected <block end>|expected '?<?block end", ("Alinhamento errado: esta linha não combina com as de cima.", "Wrong indentation: this line doesn’t match the ones above.")),
    (r"could not find expected ':'", ("Faltam os dois-pontos depois do nome.", "Missing colon after the name.")),
    (r"did not find expected '-' indicator", ("Lista desalinhada.", "Misaligned list.")),
    (r"found unexpected end of stream|quoted scalar", ("Aspas abertas e não fechadas.", "Quotes opened but not closed.")),
    (r"found undefined alias", ("Usa uma referência (*) que não existe.", "Uses a reference (*) that doesn’t exist.")),
    (r"flow (sequence|mapping)", ("Faltou fechar colchete ou chave, ou falta uma vírgula.", "A bracket or brace wasn’t closed, or a comma is missing.")),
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
                                            "msg": L(f"“{k.value}” já aparece na linha {keys[k.value]}. Só a última vale.", f"“{k.value}” already appears on line {keys[k.value]}. Only the last one counts.")})
                            keys[k.value] = k.start_mark.line + 1
                        todo += [k, v]
                elif isinstance(node, yaml.SequenceNode):
                    todo += node.value
    except yaml.MarkedYAMLError as e:
        m = e.problem_mark or e.context_mark
        full = f"{e.context or ''} {e.problem or ''}"
        msg = next((L(*m) for rx, m in YAML_SAYS if re.search(rx, full)), L(f"YAML inválido: {e.problem}", f"Invalid YAML: {e.problem}"))
        if m and "\t" in text.split("\n")[m.line][:m.column + 1]:
            msg = L("Há uma tabulação. O YAML só aceita espaços no começo da linha.", "There is a tab. YAML only accepts spaces at the start of a line.")
        out.append({"line": m.line + 1 if m else 1, "col": m.column + 1 if m else 1, "sev": "error", "msg": msg})
    except yaml.YAMLError:
        out.append({"line": 1, "col": 1, "sev": "error", "msg": L("Há um caractere que o YAML não aceita.", "There is a character YAML doesn’t accept.")})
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
        says = {"Expecting property name": ("Falta um nome entre aspas ou sobrou uma vírgula", "A quoted name is missing or there is an extra comma"), "Expecting ',' delimiter": ("Falta uma vírgula", "Missing comma"),
              "Expecting ':' delimiter": ("Faltam os dois-pontos", "Missing colon"), "Expecting value": ("Falta um valor", "Missing value"), "Extra data": ("Há conteúdo sobrando depois do fim", "There is extra content after the end"),
              "Unterminated string": ("Aspas abertas e não fechadas", "Quotes opened but not closed"), "Illegal trailing comma": ("Vírgula sobrando no fim", "Extra comma at the end")}
        return err(e.lineno, e.colno, next((L(*v) for k, v in says.items() if e.msg.startswith(k)), L(f"JSON inválido: {e.msg}", f"Invalid JSON: {e.msg}")) + ".")
    except ET.ParseError as e:
        return err(e.position[0], e.position[1] + 1, L("XML inválido: marcação aberta, fechada ou escrita errado.", "Invalid XML: a tag is opened, closed or written wrong."))
    except SyntaxError as e:
        return err(e.lineno, e.offset, L(f"Python inválido: {e.msg}.", f"Invalid Python: {e.msg}."))
    except tomllib.TOMLDecodeError as e:
        m = re.search(r"line (\d+), column (\d+)", str(e))
        return err(int(m[1]) if m else 1, int(m[2]) if m else 1, L(f"TOML inválido: {str(e).split(' (at')[0]}.", f"Invalid TOML: {str(e).split(' (at')[0]}."))
    except (RecursionError, ValueError, MemoryError):
        return err(1, 1, L("Não foi possível conferir este arquivo.", "This file couldn’t be checked."))
    return []
