# HTML Preview Rule

当你在工作区新建或更新 `.html` / `.htm` 文件（且不在 `brain` 目录内）时，如果 `agy-html-preview` 已启用：
1. 若用户要求预览或需跨端（含网页版）展示，优先调用 `preview_html` MCP 工具打开交互式预览；
2. 在最终回复中附带 1 条桌面端副栏直达胶囊（同一文件不重复）：`[预览 <文件名>](sidecar://agy-html-preview/viewer/?file=<POSIX相对路径>)`。
