[Português](docs/CONTRIBUTING.pt-BR.md)

# Contributing

## Run without Home Assistant
```
pip install aiohttp pyyaml
python testes/simular.py
```
Open `http://localhost:8099`. The folders, Home Assistant and Google Drive are simulated.

## Test
```
python testes/testar.py
node testes/tela.js pc
node testes/tela.js celular
node testes/tela.js ingles
```
The screen tests need Playwright (`npm i playwright && npx playwright install chromium`). With a folder at the end of the command, they also save screenshots.

## Where things are
| File | Purpose |
|---|---|
| `assis_files/app.py` | Server and file operations |
| `assis_files/idioma.py` | Language of the server messages |
| `assis_files/versoes.py` | Settings, history, trash and Git |
| `assis_files/tipos.py` | Warnings by file type and checks for YAML, JSON and others |
| `assis_files/drive.py` | Google Drive |
| `assis_files/web/` | Interface, no build step |
| `editor/` | CodeMirror bundle. After changing it: `npm ci && npm run build` |
| `arte/` | Vector logo. `node arte/png.js` generates the PNGs |

## Before submitting
- Every text on screen in both languages, in simple sentences: `L('texto em português', 'text in English')`, the same in the interface and the server.
- Anything that deletes or replaces must be reversible, or warn that it isn’t.
- For each version, change the number in `assis_files/config.yaml` and `assis_files/CHANGELOG.md`.
- Never submit files from your home, addresses or passwords.
