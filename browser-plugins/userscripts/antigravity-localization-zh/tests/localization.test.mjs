import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BASE_DIR = path.resolve(__dirname, '..');
const LOADER_PATH = path.join(BASE_DIR, 'antigravity-localization-zh.user.js');
const DICT_PATH = path.join(BASE_DIR, 'dist', 'dictionary.js');
const TRANSLATOR_PATH = path.join(BASE_DIR, 'dist', 'dom-translator.js');

const loaderSource = fs.readFileSync(LOADER_PATH, 'utf8');
const dictSource = fs.readFileSync(DICT_PATH, 'utf8');
const translatorSource = fs.readFileSync(TRANSLATOR_PATH, 'utf8');

test('loader userscript stays lightweight (< 4 KB) for mobile Tampermonkey install preview', () => {
  assert.ok(Buffer.byteLength(loaderSource, 'utf8') < 4096);
});

test('versioned @require directives match @version for cache busting', () => {
  const versionMatch = loaderSource.match(/^\/\/\s*@version\s+(\S+)/m);
  assert.ok(versionMatch, 'missing @version header');
  const version = versionMatch[1];
  assert.match(loaderSource, new RegExp(`@require\\s+https://.*/dist/dictionary\\.js\\?v=${version.replace(/\./g, '\\.')}`));
  assert.match(loaderSource, new RegExp(`@require\\s+https://.*/dist/dom-translator\\.js\\?v=${version.replace(/\./g, '\\.')}`));
});

test('no file contains innerHTML/outerHTML or giant single-line payloads (> 4096 chars)', () => {
  for (const [name, src] of [
    ['loader', loaderSource],
    ['dictionary', dictSource],
    ['dom-translator', translatorSource],
  ]) {
    assert.equal(/\binnerHTML\b|\bouterHTML\b/.test(src), false, `${name} must not use innerHTML/outerHTML`);
    const maxLine = src.split('\n').reduce((m, line) => Math.max(m, line.length), 0);
    assert.ok(maxLine <= 4096, `${name} has an overly long line (${maxLine} chars)`);
  }
});

test('@require execution order loads dictionary, initializes translator at document-start, and cleans up temp globals', () => {
  const events = [];
  const sandbox = {
    window: null,
    document: {
      readyState: 'loading',
      body: null,
      documentElement: null,
      addEventListener: (ev) => events.push(ev),
    },
    Element: { prototype: { attachShadow: function () { return {}; } } },
    history: { pushState() {}, replaceState() {} },
    console,
    setTimeout,
    clearTimeout,
    Map,
    Set,
    WeakMap,
    WeakSet,
    RegExp,
    Object,
    Array,
    Promise,
    Math,
    Number,
    String,
    JSON,
  };
  sandbox.window = sandbox;

  vm.runInNewContext(dictSource, sandbox, { filename: DICT_PATH });
  assert.ok(Object.keys(sandbox.__AGY_ZH_DICTIONARY__).length > 5000);
  assert.ok(Object.keys(sandbox.__AGY_ZH_CORE_WORDS__).length > 50);

  vm.runInNewContext(translatorSource, sandbox, { filename: TRANSLATOR_PATH });
  vm.runInNewContext(loaderSource, sandbox, { filename: LOADER_PATH });

  assert.equal(sandbox.__agyDomTranslatorInitialized, true);
  assert.ok(events.includes('DOMContentLoaded'));
  assert.equal(sandbox.__AGY_ZH_DICTIONARY__, undefined);
  assert.equal(sandbox.__AGY_ZH_CORE_WORDS__, undefined);
});
