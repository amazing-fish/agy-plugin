# 浏览器插件（Browser Plugins & Userscripts）

本目录专门存放运行在**浏览器侧**、针对 Antigravity 网页版（`antigravity.google.com`）进行增强的插件与用户脚本，与仓库根目录 [`plugins/`](../plugins/) 中的 **Antigravity 内置插件**（MCP Apps、`AUX_PANE` Sidecars、Skills、Rules）明确区分。

## 目录结构

```text
browser-plugins/
├── userscripts/                         # 通用用户脚本（Violentmonkey / Tampermonkey 一键安装）
│   ├── antigravity-topbar-fullscreen/   # 顶栏三个点左侧一键全屏切换按钮（移动端 / 桌面通用）
│   └── antigravity-localization-zh/     # Antigravity 网页版中文汉化（同步上游 v2.43.1 MIT）
└── extensions/                          # 完整浏览器扩展预留目录（MV3 / Firefox WebExtension）
```

## 快速安装（油猴 / 暴力猴）

在安卓 Firefox（或桌面 Chrome / Edge / Vivaldi）中安装 **Violentmonkey** 或 **Tampermonkey** 后，直接点下方链接即可安装：

| 名称 | 版本 | 说明 | 一键安装 |
| --- | --- | --- | --- |
| [`antigravity-topbar-fullscreen`](./userscripts/antigravity-topbar-fullscreen/README.md) | `v3.1.1` | 在顶栏 `⋮` 左侧添加原生风格全屏/退出切换按钮，兼容 Google Trusted Types | [安装 `.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-topbar-fullscreen/antigravity-topbar-fullscreen.user.js) |
| [`antigravity-localization-zh`](./userscripts/antigravity-localization-zh/README.md) | `v2.43.1.1` | 网页版无损中文汉化（同步上游 `Antigravity-Chinese-Localization` v2.43.1） | [安装 `.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js) |
