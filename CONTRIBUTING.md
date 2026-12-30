# Como contribuir

## Rodar sem Home Assistant
```
pip install aiohttp pyyaml
python testes/simular.py
```
Abra `http://localhost:8099`. As pastas, o Home Assistant e o Google Drive são de mentira.

## Testar
```
python testes/testar.py
node testes/tela.js pc
node testes/tela.js celular
```
Os testes de tela precisam do Playwright (`npm i playwright && npx playwright install chromium`). Com uma pasta no fim do comando, eles também salvam os prints.

## Onde está cada coisa
| Arquivo | Função |
|---|---|
| `assis_files/app.py` | Servidor e operações com arquivos |
| `assis_files/versoes.py` | Ajustes, histórico, lixeira e Git |
| `assis_files/tipos.py` | Avisos por tipo de arquivo e conferência de YAML, JSON e outros |
| `assis_files/drive.py` | Google Drive |
| `assis_files/web/` | Tela, sem etapa de montagem |
| `editor/` | Pacote do CodeMirror. Depois de mudar: `npm ci && npm run build` |
| `arte/` | Logo em vetor. `node arte/png.js` gera os PNG |

## Antes de enviar
- Textos da tela em português simples.
- Toda operação que apaga ou substitui precisa ter volta, ou avisar que não tem.
- A cada versão, mude o número em `assis_files/config.yaml` e `assis_files/CHANGELOG.md`.
- Nunca envie arquivos da sua casa, endereços ou senhas.
