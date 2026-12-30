#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const upstreamDir = process.argv[2];
if (!upstreamDir) {
  console.error('Usage: node build-from-upstream.mjs <path-to-Antigravity-Chinese-Localization>');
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

const compactDict = JSON.stringify(dictionary);
const compactCore = JSON.stringify(coreWords);
const payload = templateSource
  .replace('/* __AGY_DICTIONARY__ */ {}', () => compactDict)
  .replace('/* __AGY_CORE_WORDS__ */ {}', () => compactCore)
  .trim();

const version = `${pkg.version}.1`;
const header = `// ==UserScript==
// @name         Antigravity 网页版中文汉化（上游同步版）
// @namespace    https://github.com/amazing-fish/agy-plugin
// @version      ${version}
// @description  将开源 Antigravity-Chinese-Localization (v${pkg.version}, MIT) 的无损 DOM 汉化引擎适配为网页版用户脚本，支持移动端 Firefox / 桌面浏览器（@grant none 运行于 MAIN 世界，无需单独 page-bridge）
// @author       antigravity-cn-community (upstream) / amazing-fish (userscript packaging)
// @license      MIT
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @homepageURL  https://github.com/amazing-fish/agy-plugin/tree/main/browser-plugins/userscripts/antigravity-localization-zh
// @downloadURL  https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js
// @updateURL    https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-localization-zh/antigravity-localization-zh.user.js
// @grant        none
// @run-at       document-start
// ==/UserScript==

/*
 * Upstream source: https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization
 * Upstream version: v${pkg.version} (MIT License)
 * See LICENSE-UPSTREAM-MIT.txt in the same directory for full copyright and license terms.
 */

`;

const outDir = path.resolve(__dirname, '..');
const outFile = path.join(outDir, 'antigravity-localization-zh.user.js');
fs.writeFileSync(outFile, header + payload + '\n', 'utf8');

const upstreamLicense = path.join(resolvedUpstream, 'LICENSE');
if (fs.existsSync(upstreamLicense)) {
  fs.copyFileSync(upstreamLicense, path.join(outDir, 'LICENSE-UPSTREAM-MIT.txt'));
}

console.log(`Built ${outFile} (${(fs.statSync(outFile).size / 1024).toFixed(1)} KB, upstream v${pkg.version})`);
