# agy-html-preview (`HTML Preview Switcher`)

Universal **Preview / Source / Split** sidecar extension for Google Antigravity 2.0 Desktop and Web Remote Control (`antigravity.google.com`). Preview any `.html` / `.htm` file in your open workspace directly inside the `AUX_PANE` without copying files into `~/.gemini/antigravity/brain/`.

## Features

- **Workspace-Wide HTML Discovery**: Scans all open workspace roots (skipping `.git`, `node_modules`, `.venv`, `dist`), sorted by `mtimeMs` descending.
- **Desktop & Web Remote Control Ready (`v1.1.0`)**:
  - Gateway-prefix-safe relative API & asset URLs (`document.baseURI` + `token` pass-through for `api/raw/*`).
  - Automatic Remote Web detection: replaces host-side `cmd /c start` with synchronous client-side new-tab preview (`新标签`) under `allow-popups`, plus an **导出** button with sandbox-safe fallback.
  - Touch-friendly splitter (`touch-action: none` + coarse-pointer hit targets) and resilient `workspace-change` timeout fallback for mobile/web browsers.
- **Instant View Switching**: `Preview` (`Ctrl+1`), `Source` (`Ctrl+2`), and `Split` (`Ctrl+3`) with scroll-position ratio retention and automatic vertical stacking on narrow panes (`< 720px`).
- **Live File Watch**: Polls `mtimeMs` with idle backoff (`1.5s` → `5s`) and `300ms` debounce, refreshing preview while preserving view mode and scroll ratio.
- **Safe Sandbox by Default**: Renders HTML inside `<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">` (`srcdoc`, no `allow-same-origin`) so previewed pages cannot access `window.parent.sidecar`.
- **Optional Local Assets Mode**: Toggle to **本地资源** when an HTML file references relative `./style.css`, `./app.js`, or local images; served read-only via `api/raw/:rootId/*` with `X-Content-Type-Options: nosniff` and strict `Content-Security-Policy` (`connect-src 'none'`).
- **Agent Hand-off**: Send targeted revision requests straight to the active Antigravity conversation via `window.sidecar.agent.sendMessage`.

## Installation (Windows PowerShell)

```powershell
# 1. Install to %USERPROFILE%\.gemini\config\plugins\agy-html-preview
node scripts/install.mjs install

# 2. Validate encoding (UTF-8 no BOM), manifests, and strict agy schema (if installed)
node scripts/install.mjs validate

# Or use the PowerShell wrapper:
.\scripts\install.ps1 install
```

Then open **Customizations → Installed** in Antigravity Desktop 2.0, ensure **HTML Preview Switcher** is enabled, and open **HTML Preview** from the right auxiliary pane `+` button or click any `.html` file / `sidecar://agy-html-preview/viewer/?file=...` pill. When connecting remotely via `https://antigravity.google.com/`, the sidecar is served through the host gateway and automatically switches into Remote Web mode.

## Uninstall

```powershell
node scripts/install.mjs uninstall
```

## Troubleshooting (Windows)

- **Plugin not visible**: Ensure all JSON files are UTF-8 without BOM (`node scripts/install.mjs validate` checks this automatically) and reopen or reload Customizations.
- **Local CSS/JS or images not loading**: Switch the toolbar mode pill from **沙箱** to **本地资源**.
- **Remote Web popup blocked**: Allow popups for `antigravity.google.com` when using **新标签** / **导出** inside sandboxed remote frames.
- **Standalone browser testing**: Run `node sidecars/viewer/server.mjs --standalone --workspace <path> --port 43123`.
