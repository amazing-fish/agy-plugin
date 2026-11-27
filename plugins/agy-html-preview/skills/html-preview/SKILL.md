---
name: html-preview
description: Locate a workspace .html or .htm file (or the latest modified one) and surface a clickable sidecar:// pill to open it in the HTML Preview side pane.
---

# HTML Preview Skill (`/html-preview`)

当用户输入 `/html-preview [路径]` 或要求在右侧副栏预览工作区 HTML 文件时执行以下步骤：

1. **确定目标文件**：
   - 若用户指定了路径或文件名，在当前工作区内查找最匹配的 `.html` / `.htm` 文件。
   - 若未指定路径，扫描当前工作区（跳过 `.git`、`node_modules`、`.venv`、`dist`），选取最近修改（`mtime` 最新）的 `.html` / `.htm` 文件。
   - 严禁指向工作区之外或系统目录；路径统一转换为 POSIX 风格相对路径（如 `reports/briefing.html`）。
2. **输出直达胶囊**：
   - 默认模式输出：`[预览 <文件名>](sidecar://agy-html-preview/viewer/?file=<相对路径>)`
   - 若用户明确要求源码或分屏对照，附加 `&mode=source` 或 `&mode=split`。
   - 针对同一文件在单次回复中只输出 1 个胶囊。
3. **兜底提示**：
   - 若当前工作区没有 `.html` / `.htm` 文件，明确告知用户并仍可提供 `[打开 HTML Preview](sidecar://agy-html-preview/viewer/)`。
