// ==UserScript==
// @name         Antigravity 网页版中文汉化（上游同步版）
// @namespace    https://github.com/amazing-fish/agy-plugin
// @version      2.43.1.2
// @description  将开源 Antigravity-Chinese-Localization (v2.43.1, MIT) 的无损 DOM 汉化引擎封装为轻量壳 + @require 网页版脚本，解决移动端 Tampermonkey 安装大文件时标签页闪退问题
// @author       antigravity-cn-community (upstream) / amazing-fish (userscript packaging)
// @license      MIT
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @homepageURL  https://github.com/amazing-fish/agy-plugin/tree/main/browser-plugins/userscripts/antigravity-localization-zh
// @downloadURL  https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js
// @updateURL    https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js
// @require      https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/dist/dictionary.js?v=2.43.1.2
// @require      https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/dist/dom-translator.js?v=2.43.1.2
// @grant        none
// @run-at       document-start
// ==/UserScript==

/*
 * Upstream source: https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
 * Upstream version: v2.43.1 (MIT License)
 * See LICENSE-UPSTREAM-MIT.txt for full copyright and license terms.
 *
 * This file is intentionally a lightweight (~1 KB) loader shell. The dictionary and DOM
 * translator are pulled via @require and cached locally by Tampermonkey / Violentmonkey
 * at install time so mobile browsers never choke rendering a 1 MB+ file in the install UI.
 */
(function () {
  'use strict';
})();
