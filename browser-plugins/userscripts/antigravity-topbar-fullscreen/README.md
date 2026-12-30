# `antigravity-topbar-fullscreen` (`v3.1.1`)

在 Antigravity 网页版（`antigravity.google.com`）顶部栏右上角三个点（`⋮`）左侧添加一个轻巧、原生风格的一键全屏切换按钮，解决移动端浏览器（如安卓 / 鸿蒙出境易中的 Firefox）顶栏占用纵向空间的问题。

## 特性

- **原生融合外观**：`28px × 28px` 透明底按钮 + `15px` 线性 SVG 图标，自动适配 Antigravity 深色 / 浅色主题，紧贴顶栏 `⋮` 左侧对齐。
- **一键切换全屏 / 退出全屏**：点击瞬间响应图标切换，自带防连点保护与 `fullscreenchange` / `visualViewport` 同步对齐。
- **兼容 Google 严格安全策略**：零 `innerHTML`、零 `<style>` 注入，完全兼容 Google 网页的 Trusted Types / CSP 策略。
- **低开销保活**：不依赖高频 DOM 轮询重排，仅在窗口变化、全屏切换及路由变化时同步位置。

## 安装方式

1. 在支持用户脚本的浏览器（如安卓 Firefox、Edge、Vivaldi、桌面 Chrome/Edge）中安装 **Violentmonkey（暴力猴）** 或 **Tampermonkey（篡改猴）**。
2. 点击下方 Raw 链接一键安装（支持自动更新）：
   - [安装 `antigravity-topbar-fullscreen.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-topbar-fullscreen/antigravity-topbar-fullscreen.user.js)
3. 刷新 `https://antigravity.google.com` 即可在顶栏 `⋮` 左侧看到全屏切换按钮。
