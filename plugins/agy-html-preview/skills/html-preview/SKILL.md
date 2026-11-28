---
name: html-preview
description: Locate a workspace .html or .htm file (or the latest modified one), open it via the preview_html MCP App (works on Antigravity Web and Desktop), and surface a clickable sidecar:// pill.
---

# HTML Preview Skill (`/html-preview`)

当用户输入 `/html-preview [路径]` 或要求在副栏/网页端预览工作区 HTML 文件时执行：

1. **定位目标文件**：
   - 若用户指定了路径或文件名，在当前工作区内匹配 `.html` / `.htm` 文件（严禁越出工作区）。
   - 若未指定，选取工作区内最近修改（`mtime` 最新，跳过 `.git`、`node_modules`、`.venv`、`dist`）的 `.html` / `.htm` 文件。
2. **调用 MCP App 打开交互预览（Web + Desktop 通用）**：
   - 调用 `preview_html` 工具（传入 `filePath`、`workspacePath` 及可选 `mode: preview|source|split`），在当前会话/副栏渲染交互式 HTML Preview。
3. **补充桌面端直达胶囊**：
   - 在回复中输出 1 条可点击胶囊：`[预览 <文件名>](sidecar://agy-html-preview/viewer/?file=<POSIX相对路径>)`（若无 HTML 文件则输出 `[打开 HTML Preview](sidecar://agy-html-preview/viewer/)`）。
