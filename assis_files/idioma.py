"""Idioma das mensagens: L("texto em português", "text in English"). Vale para todo o app e muda em Ajustes."""
LANGS = ("en", "pt")
now = "en"


def use(lang):
    global now
    now = lang if lang in LANGS else "en"


def L(pt, en):
    return pt if now == "pt" else en


# a atividade e o motivo de cada versão ficam gravados em português e são traduzidos ao mostrar
SAVED = {
    "moveu": "moved", "copiou": "copied", "extraiu": "extracted", "editou": "edited", "criou": "created", "renomeou": "renamed", "apagou": "deleted",
    "apagou de vez": "permanently deleted", "recuperou": "recovered", "esvaziou a lixeira": "emptied the trash", "apagou da lixeira": "deleted from the trash",
    "compactou": "compressed", "enviou": "uploaded", "baixou": "downloaded", "restaurou": "restored", "ligou o Git em": "turned on Git in",
    "gravou no Git": "committed to Git", "restaurou do Git": "restored from Git", "recarregou o YAML": "reloaded the YAML in", "enviou ao Drive": "sent to Drive",
    "trouxe do Drive": "got from Drive", "apagou no Drive": "deleted from Drive", "ligou": "turned on", "desligou": "turned off", "backup antes de salvar": "backup before saving",
    "proteção contra acesso total": "full access protection",
    "substituído": "replaced", "antes de salvar": "before saving", "antes de restaurar": "before restoring", "guardada por você": "kept by you",
}


def shown(text):
    return L(text, SAVED.get(text, text))
