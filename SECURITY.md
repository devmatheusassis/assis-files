[Português](docs/SECURITY.pt-BR.md)

# Security and privacy

## What the app accesses
- **Home Assistant folders:** configuration, apps, app data, backup, media, shared and certificates, to read and write.
- **Home Assistant API:** entity and action names for suggestions, checking the configuration and reloading the YAML.
- **Supervisor:** only to read and change whether this app appears in the sidebar.
- **Google Drive:** only after you turn it on. The app reads the Google Drive integration’s authorization in `.storage`, writes nothing there, and talks directly to Google. If the integration uses Home Assistant Cloud, renewal goes through it.
- **Internet:** nothing else. No data is collected.

## Protections
- **Full access protection**, on by default: the server only accepts paths inside `homeassistant` and refuses to delete, move or rename what Home Assistant needs. Any administrator can turn it off, after confirming.
- Only answers requests coming from Home Assistant, which requires an administrator login. Opens no network port.
- Paths and links that leave the allowed folders are refused, including inside extracted archives.
- HTML pages are never opened inside Home Assistant, only as text.
- Git runs without hooks and without external programs from the repository.
- Files are written separately and swapped in one step: a power cut doesn’t leave them half written.
- Versions and trash stay in the app’s data, with restricted access. **Settings → Activity** shows who changed what.

Unsaved drafts stay in the browser, except for files with passwords, keys or internal data.

## Found a vulnerability?
Don’t open a public issue. Use **Security → Report a vulnerability** on GitHub.
