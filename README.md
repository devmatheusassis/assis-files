<p align="center"><img src="assis_files/logo.png" alt="Assis Files" width="260"></p>

<p align="center">File manager and editor for Home Assistant, with backups, history and Git.<br>In English and Portuguese, for phone and desktop.</p>

<p align="center"><img src="docs/images/pc-lista.jpg" width="72%" alt="File list on desktop"> <img src="docs/images/cel-lista.jpg" width="22%" alt="File list on a phone"></p>

**English** · [Português](README.pt-BR.md)

## What it does
- **Organizes:** folder tree, address bar, create, rename, copy, move, duplicate, compress and extract.
- **Edits:** syntax colors, multiple tabs, find and replace, and suggestions with your own entities.
- **Protects:** keeps the previous version before saving, points out YAML, JSON and Python errors, and warns you if someone else changed the file.
- **Blocks accidents:** by default, only the configuration folder is accessible, and what Home Assistant needs can’t be deleted.
- **Warns** when a file needs care: passwords, keys, databases and Home Assistant internal data.
- **Goes back in time:** compares and restores versions of each file, with Git for the whole folder.
- **Recovers:** what you delete goes to the trash.
- **Transfers:** uploads files of any size, by dragging or from your phone, and downloads folders as `.zip`.
- **Searches** by name or by text inside files.
- **Google Drive:** sends and gets files, if the integration is already in your Home Assistant.

## Install
Click the button, confirm adding the repository to your Home Assistant and tap **Install**:

[![Open Assis Files in my Home Assistant](https://my.home-assistant.io/badges/supervisor_app.svg)](https://my.home-assistant.io/redirect/supervisor_app/?app=af5f4f21_assis_files&repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-files)

Then start the app and open it. The first time, it offers to appear in the Home Assistant **sidebar**. The language is in **Settings → Language**.

<details>
<summary>Button didn’t work? Install manually</summary>

1. Open **Settings → Apps → App store** (**Add-ons** in older versions).
2. In the **⋮ → Repositories** menu, add `https://github.com/devmatheusassis/assis-files`.
3. Search for **Assis Files** and install it.

Or use this button, which only adds the repository:

[![Add the repository to my Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-files)
</details>

Requires Home Assistant OS, on amd64 or aarch64.

## Screenshots

| | |
|---|---|
| ![Editor with suggestions](docs/images/pc-editor.jpg) | ![Compare changes](docs/images/pc-comparar.jpg) |
| Editor with entity suggestions | What changed, side by side |
| ![YAML error](docs/images/pc-erro.jpg) | ![Version control](docs/images/pc-git.jpg) |
| Error warning before saving | Version control with Git |

<p align="center"><img src="docs/images/cel-inicio.jpg" width="24%" alt="Home on a phone"> <img src="docs/images/cel-arvore.jpg" width="24%" alt="Folder tree on a phone"> <img src="docs/images/cel-editor.jpg" width="24%" alt="Editor on a phone"> <img src="docs/images/cel-selecao.jpg" width="24%" alt="Selection on a phone"></p>

The images show a fictional home, created for the tests.

## More
- [How to use](assis_files/DOCS.md)
- [Security and privacy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Report a problem](https://github.com/devmatheusassis/assis-files/issues)

## Author
Developed by **Matheus Henrique de Assis** · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

## License
[MIT](LICENSE). Third-party components follow [their own licenses](assis_files/web/vendor/LICENCAS.txt). Independent project, not affiliated with Home Assistant or Google.
