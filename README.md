# agy-plugin

Google Antigravity 插件集合，按运行环境明确区分 **Antigravity 内置插件** 与 **浏览器插件（网页版增强）**。

## Repository Layout

```text
agy-plugin/
├── plugins/                                           # Antigravity 内置插件（MCP Apps / AUX_PANE Sidecars / Skills / Rules）
│   └── agy-html-preview/                              # Universal HTML Preview / Source / Split plugin (Web + Desktop)
└── browser-plugins/                                   # 浏览器插件与用户脚本（面向 Antigravity 网页版 antigravity.google.com）
    ├── userscripts/                                   # 油猴 / 暴力猴用户脚本（移动端 Firefox / 桌面浏览器一键安装）
    │   ├── antigravity-topbar-fullscreen/             # 顶栏三个点（⋮）左侧一键全屏切换按钮
    │   └── antigravity-localization-zh/               # Antigravity 网页版中文汉化（同步上游 v2.43.1 MIT）
    └── extensions/                                    # 完整浏览器扩展预留目录（MV3 / Firefox WebExtension）
```

---

## 1. Antigravity 内置插件（`plugins/`）

运行在 Antigravity 客户端/云端插件体系内的插件（MCP Apps、`AUX_PANE` Sidecars、Skills、Rules）。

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

---

## 2. 浏览器插件与用户脚本（`browser-plugins/`）

运行在浏览器端，专门增强 **Antigravity 网页版（`antigravity.google.com`）** 体验，详细说明见 [`browser-plugins/README.md`](./browser-plugins/README.md)。

| 插件 / 脚本 | 类型 | 版本 | 说明 | 安装 |
| --- | --- | --- | --- | --- |
| [`antigravity-topbar-fullscreen`](./browser-plugins/userscripts/antigravity-topbar-fullscreen/README.md) | Userscript | `v3.1.1` | 在顶栏 `⋮` 左侧添加轻巧原生风格全屏/退出切换按钮，兼容 Google Trusted Types CSP | [一键安装 `.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-topbar-fullscreen/antigravity-topbar-fullscreen.user.js) |
| [`antigravity-localization-zh`](./browser-plugins/userscripts/antigravity-localization-zh/README.md) | Userscript | `v2.43.1.2` | Antigravity 网页版中文汉化（轻量 `@require` 壳，同步上游 `Antigravity-Chinese-Localization` v2.43.1 MIT） | [一键安装 `.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js) |
