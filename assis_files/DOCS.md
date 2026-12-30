# Assis Files

File manager and editor for Home Assistant.

[Português](https://github.com/devmatheusassis/assis-files/blob/main/assis_files/DOCS.pt-BR.md)

## Getting started
1. Start the app and open it.
2. Accept **Show in sidebar**, or turn it on later in **Settings**.
3. In **Files**, open **homeassistant**: it is the Home Assistant configuration folder.

**Language:** English or Portuguese, in **Settings → Language**. It applies to everyone who uses the app.

## Files
- **Address bar:** tap a folder in the path to open it, or the arrow next to it to see its subfolders. Tap the pencil to type or paste a path, such as `/homeassistant/www`.
- **Back, forward and up:** arrows next to the path.
- **Size of everything:** in **Settings**, change the whole screen, only the text, the editor text or the list height. It applies per device.
- **Select several:** on a phone, hold an item. On a computer, use the box next to the name, `Ctrl` or `Shift`.
- **Copy or move:** choose the option, open the destination folder and tap **Paste here**.
- **Upload:** **New** button, or drag from your computer to the list.
- **Hidden items** (names starting with a dot): tap the eye in the folder tree.
- **Trash:** keeps deleted items for 30 days. Items over 1 GB are deleted permanently, with a warning.

## Editor
- **Save:** button or `Ctrl+S`. The previous version goes to the file’s **History** (clock).
- **Back up before saving:** on by default. In **Settings** you can also create a `.bak` copy in the same folder.
- **Errors:** the app checks YAML, JSON, Python, TOML and XML and asks before saving with an error.
- **After changing a YAML file:** tap **Check** and, if it is valid, **Reload YAML**.
- **Locked files:** internal data, databases and keys open read-only. **Unlock editing** unlocks them.
- **Files over 5 MB:** only the end is shown, read-only.

| Shortcut | What it does |
|---|---|
| `Ctrl+S` | Save |
| `Ctrl+F` | Find and replace in the file |
| `Ctrl+P` | Find a file by name |
| `Ctrl+Shift+F` | Search text in files |
| `Ctrl+L` | Type a path |
| `Alt+↑` | Go up one folder |
| `F2`, `Delete` | Rename or delete the selected item |

## History and version control
- **History:** automatic, per file. Keeps up to 50 versions for 90 days.
- **Versions (Git):** for the whole folder, with a description for each commit. Start in **Versions → Start in this folder**.
- In the configuration folder, the app creates a `.gitignore` that leaves out `secrets.yaml`, `.storage`, databases and logs. If the folder already has a `.gitignore`, it isn’t changed.
- Everything stays on your server. To push to GitHub, use Git from a terminal, and only to a private repository.

## Google Drive
Requires the Home Assistant **Google Drive** integration, the same one used for backups. If you have it, **Drive** appears in the menu. Tap **Turn on** to use it.

- Files go to the **Assis Files** folder in your Drive. Folders are sent as `.zip`.
- Google only shows what was sent by Home Assistant and Assis Files. The rest of your Drive doesn’t appear.
- Home Assistant backups appear, but can only be deleted from its backups page.

## Security
- **Full access protection**, in **Settings → Security**, is on by default. While it is on:
  - only the `homeassistant` folder is accessible; `addons`, `addon_configs`, `share`, `media`, `backup` and `ssl` are hidden;
  - what Home Assistant needs to work can be edited, but not deleted, moved or renamed: the main configuration files, passwords, internal data, the database, `custom_components`, and the files and folders included from `configuration.yaml`.
- Turning protection off asks for confirmation and applies to everyone who uses the app.
- Every deletion asks for confirmation.
- Only administrators can open Assis Files, and only from inside Home Assistant.
- With protection off, the app reads and writes the configuration, apps, app data, backup, media, shared and certificates folders.
- The history keeps copies of what you edit, including `secrets.yaml`, and is part of the app backup. Protect your backups with a password. The trash isn’t included.

## Common problems
- **Drive doesn’t appear:** check that the Google Drive integration is active and reload the page.
- **“Google no longer accepts this authorization”:** reconnect the Google Drive integration in Home Assistant.
- **A change had no effect:** check the configuration and reload the YAML. Changes to integrations need a Home Assistant restart.

## Author
Developed by Matheus Henrique de Assis · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)
