# agy-plugin

Google Antigravity 2.0 plugins collection (`AUX_PANE` sidecars, skills, and rules).

## Repository Layout

```text
agy-plugin/
└── plugins/
    └── agy-html-preview/   # Universal HTML Preview / Source / Split sidecar plugin (Desktop + Web Remote Control)
```

## Plugins

### [`agy-html-preview` (`v1.1.0`)](./plugins/agy-html-preview/README.md)

Universal HTML preview, syntax-highlighted source viewer, and responsive split-pane sidecar for any `.html` / `.htm` file in open Antigravity workspaces — compatible with both **Antigravity Desktop 2.0** and **Web Remote Control** (`antigravity.google.com`), with zero `brain` directory dependency.

```powershell
# Install globally to %USERPROFILE%\.gemini\config\plugins\agy-html-preview
node plugins/agy-html-preview/scripts/install.mjs install

# Validate encoding (UTF-8 no BOM, LF) and manifests
node plugins/agy-html-preview/scripts/install.mjs validate

# Run automated tests
node --test plugins/agy-html-preview/tests/server.test.mjs
```
