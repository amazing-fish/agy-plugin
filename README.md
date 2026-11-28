# agy-plugin

Google Antigravity 2.0 plugins collection (MCP Apps, `AUX_PANE` sidecars, skills, and rules).

## Repository Layout

```text
agy-plugin/
└── plugins/
    └── agy-html-preview/   # Universal HTML Preview / Source / Split plugin (Web + Desktop)
```

## Plugins

### [`agy-html-preview` (`v1.2.0`)](./plugins/agy-html-preview/README.md)

Universal HTML preview, syntax-highlighted source viewer, and responsive split-pane viewer for any `.html` / `.htm` file in open Antigravity workspaces — works on both **Antigravity Web (`antigravity.google.com`)** via MCP App (`preview_html`, `+` menu, sidebar) and **Antigravity Desktop 2.0** via `AUX_PANE` Sidecar, with zero `brain` directory dependency.

```powershell
# Install globally to %USERPROFILE%\.gemini\config\plugins\agy-html-preview
node plugins/agy-html-preview/scripts/install.mjs install

# Validate encoding (UTF-8 no BOM, LF), manifests, and MCP App bundle
node plugins/agy-html-preview/scripts/install.mjs validate

# Run automated tests (Sidecar + MCP App stdio tests)
node --test plugins/agy-html-preview/tests/server.test.mjs plugins/agy-html-preview/tests/mcp.test.mjs
```
