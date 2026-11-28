# agy-html-preview (`HTML Preview Switcher`)

Universal **Preview / Source / Split** extension for **Google Antigravity 2.0 Web (`antigravity.google.com` Remote Control) & Desktop App**. Preview any `.html` / `.htm` file in your open workspace without copying files into `~/.gemini/antigravity/brain/`.

## Dual Runtime Architecture (`v1.2.0`)

1. **Antigravity MCP App (`mcp_config.json` + `mcp/server.mjs` + `mcp/app.html`) — Works on Web & Desktop**:
   - Uses official MCP Apps (`SEP-1865` + `com.google.antigravity/ui`) over the Language Server's tunneled MCP stream so `antigravity.google.com` renders **HTML Preview** natively in the `+` side-pane menu, left sidebar (`global`), and inline in chat via `preview_html` / `/html-preview`.
   - Zero runtime `npm install`: `mcp/app.html` is pre-bundled into a single self-contained HTML document.
   - Supports safe relative asset inlining (**沙箱 / 内联资源**) for local CSS/JS/images without requiring any open loopback HTTP port from the browser.
2. **AUX_PANE Sidecar (`sidecars/viewer/`) — Desktop Fast Path**:
   - Binds `.html` / `.htm` file clicks and `sidecar://agy-html-preview/viewer/?file=...` pills in Antigravity Desktop App, plus `--standalone` local testing.

## Features

- **Workspace-Wide HTML Discovery**: Scans all open workspace roots (skipping `.git`, `node_modules`, `.venv`, `dist`), sorted by `mtimeMs` descending.
- **Instant View Switching**: `Preview` (`Ctrl+1`), `Source` (`Ctrl+2`), and `Split` (`Ctrl+3`) with scroll-position ratio retention and automatic vertical stacking on narrow panes (`< 720px`).
- **Live File Watch**: Polls `mtimeMs` with idle backoff and `300ms` debounce, refreshing preview while preserving view mode and scroll ratio.
- **Safe Sandbox by Default**: Renders HTML inside `<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">` (`srcdoc`, no `allow-same-origin`).
- **Agent Hand-off**: Send targeted revision requests straight to the active Antigravity conversation (`app.sendMessage` / `window.sidecar.agent.sendMessage`).

## Installation (Windows PowerShell)

```powershell
# 1. Install to %USERPROFILE%\.gemini\config\plugins\agy-html-preview
node scripts/install.mjs install

# 2. Validate encoding (UTF-8 no BOM), manifests, and MCP App bundle (< 10 MiB)
node scripts/install.mjs validate

# Or use the PowerShell wrapper:
.\scripts\install.ps1 install
```

Then open **Customizations → Installed** in Antigravity, ensure **HTML Preview Switcher** is enabled (both Desktop & Web Remote Control), and open **HTML Preview (MCP)** from the `+` menu, left sidebar, or invoke `/html-preview`.

## Rebuild MCP App Bundle (Contributors Only)

```powershell
node scripts/build-mcp-app.mjs
```

## Uninstall

```powershell
node scripts/install.mjs uninstall
```
