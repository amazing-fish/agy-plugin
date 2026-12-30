#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const upstreamDir = process.argv[2];
const revision = process.argv[3] || '2';
if (!upstreamDir) {
  console.error('Usage: node build-from-upstream.mjs <path-to-Antigravity-Chinese-Localization> [revision]');
  process.exit(1);
}

const resolvedUpstream = path.resolve(upstreamDir);
const pkg = JSON.parse(fs.readFileSync(path.join(resolvedUpstream, 'package.json'), 'utf8'));
const { dictionary, coreWords } = require(path.join(resolvedUpstream, 'src', 'dictionary.js'));
const templateSource = fs
  .readFileSync(path.join(resolvedUpstream, 'src', 'dom-translator.js'), 'utf8')
  .replace(/\r\n?/g, '\n');

if (!templateSource.includes('/* __AGY_DICTIONARY__ */ {}')) {
  throw new Error('Upstream dom-translator.js missing /* __AGY_DICTIONARY__ */ {} placeholder');
}
if (!templateSource.includes('/* __AGY_CORE_WORDS__ */ {}')) {
  throw new Error('Upstream dom-translator.js missing /* __AGY_CORE_WORDS__ */ {} placeholder');
}

const version = `${pkg.version}.${revision}`;
const baseRawUrl =
  'https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh';

const outDir = path.resolve(__dirname, '..');
const distDir = path.join(outDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });

// 1. Multi-line dictionary module (no giant single-line JSON that chokes mobile parsers/editors)
const dictionaryModule = `/*
 * Antigravity Chinese Localization Dictionary (upstream v${pkg.version}, MIT License)
 * Source: https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  window.__AGY_ZH_DICTIONARY__ = ${JSON.stringify(dictionary, null, 2)};
  window.__AGY_ZH_CORE_WORDS__ = ${JSON.stringify(coreWords, null, 2)};
})();
`;

const dictBinding = `(function () {
    const d = (typeof window !== 'undefined' && window.__AGY_ZH_DICTIONARY__) || {};
    if (typeof window !== 'undefined') {
      try { delete window.__AGY_ZH_DICTIONARY__; } catch (_) {}
    }
    return d;
  })()`;

const coreBinding = `(function () {
    const c = (typeof window !== 'undefined' && window.__AGY_ZH_CORE_WORDS__) || {};
    if (typeof window !== 'undefined') {
      try { delete window.__AGY_ZH_CORE_WORDS__; } catch (_) {}
    }
    return c;
  })()`;

// 2. DOM translator module consuming the @require'd dictionary and cleaning up temporary globals
const translatorModule =
  `/*
 * Antigravity Chinese Localization DOM Translator (upstream v${pkg.version}, MIT License)
 * Source: https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
 */
` +
  templateSource
    .replace('/* __AGY_DICTIONARY__ */ {}', () => dictBinding)
    .replace('/* __AGY_CORE_WORDS__ */ {}', () => coreBinding)
    .trim() +
  '\n';

// 3. Lightweight loader userscript (~1.2 KB) so mobile Tampermonkey/Violentmonkey install tabs never OOM
const loaderUserscript = `// ==UserScript==
// @name         Antigravity 网页版中文汉化（上游同步版）
// @namespace    https://github.com/amazing-fish/agy-plugin
// @version      ${version}
// @description  将开源 Antigravity-Chinese-Localization (v${pkg.version}, MIT) 的无损 DOM 汉化引擎封装为轻量壳 + @require 网页版脚本，解决移动端 Tampermonkey 安装大文件时标签页闪退问题
// @author       antigravity-cn-community (upstream) / amazing-fish (userscript packaging)
// @license      MIT
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @homepageURL  https://github.com/amazing-fish/agy-plugin/tree/main/browser-plugins/userscripts/antigravity-localization-zh
// @downloadURL  ${baseRawUrl}/antigravity-localization-zh.user.js
// @updateURL    ${baseRawUrl}/antigravity-localization-zh.user.js
// @require      ${baseRawUrl}/dist/dictionary.js?v=${version}
// @require      ${baseRawUrl}/dist/dom-translator.js?v=${version}
// @grant        none
// @run-at       document-start
// ==/UserScript==

/*
 * Upstream source: https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
 * Upstream version: v${pkg.version} (MIT License)
 * See LICENSE-UPSTREAM-MIT.txt for full copyright and license terms.
 *
 * This file is intentionally a lightweight (~1 KB) loader shell. The dictionary and DOM
 * translator are pulled via @require and cached locally by Tampermonkey / Violentmonkey
 * at install time so mobile browsers never choke rendering a 1 MB+ file in the install UI.
 */
(function () {
  'use strict';
})();
`;

const dictOut = path.join(distDir, 'dictionary.js');
const transOut = path.join(distDir, 'dom-translator.js');
const loaderOut = path.join(outDir, 'antigravity-localization-zh.user.js');

fs.writeFileSync(dictOut, dictionaryModule, 'utf8');
fs.writeFileSync(transOut, translatorModule, 'utf8');
fs.writeFileSync(loaderOut, loaderUserscript, 'utf8');

const upstreamLicense = path.join(resolvedUpstream, 'LICENSE');
if (fs.existsSync(upstreamLicense)) {
  fs.copyFileSync(upstreamLicense, path.join(outDir, 'LICENSE-UPSTREAM-MIT.txt'));
}

console.log(
  `Built loader (${(fs.statSync(loaderOut).size / 1024).toFixed(2)} KB), ` +
    `dist/dictionary.js (${(fs.statSync(dictOut).size / 1024).toFixed(1)} KB), ` +
    `dist/dom-translator.js (${(fs.statSync(transOut).size / 1024).toFixed(1)} KB) ` +
    `[version ${version}, upstream v${pkg.version}]`
);
