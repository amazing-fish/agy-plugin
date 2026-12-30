# `antigravity-localization-zh` (`v2.43.1.1`)

面向 Antigravity 网页版（`antigravity.google.com`）的中文汉化用户脚本，基于开源项目 [`antigravity-cn-community/Antigravity-Chinese-Localization`](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)（MIT 协议，当前同步至上游 **`v2.43.1`**）的无损 DOM 汉化引擎构建。

## 为什么做用户脚本版（以及与原 Edge MV3 `page-bridge.js` 的关系）

- 早期基于上游 `v2.32.1.2` 移植的 Edge MV3 扩展由于内容脚本运行在 `ISOLATED` 世界，需要额外的 `MAIN` 世界 `page-bridge.js` 来监听 `history.pushState` / `attachShadow`，并保留了旧版侧边栏项目拖拽坐标修复。
- 本脚本采用 **`@grant none` + `@run-at document-start`**，在浏览器中**直接运行于页面 `MAIN` 世界**，原生接管 SPA 路由与 Shadow DOM 监听，无需额外拆出 `page-bridge.js`；且上游 `v2.39.0+` 起官方已原生重写侧边栏拖拽测量，不再需要旧版 `getBoundingClientRect` 覆写补丁。
- 零 `innerHTML`、零 `<style>` 注入，完全兼容 Google 网页的 Trusted Types / CSP 策略，并自动跳过代码块与输入框。
- 支持 **移动端 Firefox（Violentmonkey / Tampermonkey）** 及桌面端各主流浏览器，**一键点链接即可安装**，无需手动复制粘贴超长代码。

## 安装方式

1. 在浏览器中安装 **Violentmonkey（暴力猴）** 或 **Tampermonkey（篡改猴）**。
2. 点击下方 Raw 链接一键安装（支持自动更新）：
   - [安装 `antigravity-localization-zh.user.js`](https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js)
3. 刷新 `https://antigravity.google.com` 即可生效。

## 从上游同步更新

```bash
git clone --depth=1 https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization /tmp/upstream-zh
node browser-plugins/userscripts/antigravity-localization-zh/scripts/build-from-upstream.mjs /tmp/upstream-zh
```

## 开源协议与致谢

核心词典与 DOM 汉化引擎来自 [`antigravity-cn-community/Antigravity-Chinese-Localization`](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)（MIT License），完整上游许可见 [`LICENSE-UPSTREAM-MIT.txt`](./LICENSE-UPSTREAM-MIT.txt)。
