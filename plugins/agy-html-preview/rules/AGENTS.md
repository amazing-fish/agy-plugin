# HTML Preview Sidecar Rule

当你在工作区新建或更新 `.html` / `.htm` 文件（且该文件不在 `brain` 目录内）时，如果 `agy-html-preview` 插件已启用，请在最终回复中附带一条可点击副栏胶囊：

`[预览 <文件名>](sidecar://agy-html-preview/viewer/?file=<相对路径>)`

约束：
- 同一会话单次回复针对同一个文件只输出 1 个胶囊，不重复刷屏。
- `<相对路径>` 使用 POSIX 风格正斜杠（如 `reports/briefing.html`）。
- 仅在目标文件位于当前工作区内时附带该胶囊。
