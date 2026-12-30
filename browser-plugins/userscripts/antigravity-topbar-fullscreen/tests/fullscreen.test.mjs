import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCRIPT_PATH = path.resolve(__dirname, '..', 'antigravity-topbar-fullscreen.user.js');
const SOURCE = fs.readFileSync(SCRIPT_PATH, 'utf8');

function createHarness({
  bodyBg = 'rgba(0, 0, 0, 0)',
  htmlBg = 'rgba(0, 0, 0, 0)',
  prefersDark = false,
  hasRequestFullscreen = true,
  hasExitFullscreen = true,
} = {}) {
  const elementsById = new Map();
  let fullscreenEl = null;
  let reqCalls = 0;
  let exitCalls = 0;

  function makeElement(tag) {
    const listeners = new Map();
    const attrs = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      type: '',
      title: '',
      dataset: {},
      style: {},
      children,
      get firstChild() {
        return children[0] || null;
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.get(k) || null;
      },
      appendChild(child) {
        children.push(child);
        if (child.id) elementsById.set(child.id, child);
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        return child;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        const ev = { preventDefault() {}, stopPropagation() {}, ...event };
        for (const fn of listeners.get(type) || []) fn(ev);
      },
    };
    return el;
  }

  const body = makeElement('body');
  const documentElement = makeElement('html');
  if (hasRequestFullscreen) {
    documentElement.requestFullscreen = async () => {
      reqCalls += 1;
      fullscreenEl = documentElement;
    };
  }

  const doc = {
    body,
    documentElement,
    hidden: false,
    get fullscreenElement() {
      return fullscreenEl;
    },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    createElement(tag) {
      return makeElement(tag);
    },
    createElementNS(_ns, tag) {
      return makeElement(tag);
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
  };

  if (hasExitFullscreen) {
    doc.exitFullscreen = async () => {
      exitCalls += 1;
      fullscreenEl = null;
    };
  }

  const timers = [];
  const sandbox = {
    document: doc,
    window: null,
    innerWidth: 400,
    getComputedStyle(target) {
      if (target === body) return { backgroundColor: bodyBg };
      if (target === documentElement) return { backgroundColor: htmlBg };
      return { backgroundColor: 'rgba(0, 0, 0, 0)' };
    },
    matchMedia(query) {
      return {
        matches: query.includes('dark') ? prefersDark : false,
        addEventListener() {},
      };
    },
    requestAnimationFrame(cb) {
      cb();
      return 1;
    },
    setTimeout(fn, ms) {
      const id = timers.length + 1;
      timers.push({ id, fn, ms });
      return id;
    },
    setInterval() {
      return 1;
    },
    addEventListener() {},
    Promise,
    Math,
    parseFloat,
    Boolean,
    Object,
  };
  sandbox.window = sandbox;

  vm.runInNewContext(SOURCE, sandbox, { filename: SCRIPT_PATH });
  const btn = elementsById.get('agy-topbar-fs-btn');
  assert.ok(btn, 'fullscreen toggle button should be mounted');

  return {
    btn,
    get reqCalls() {
      return reqCalls;
    },
    get exitCalls() {
      return exitCalls;
    },
    flushBusy() {
      for (const t of timers.splice(0)) {
        if (t.ms === 260) t.fn();
      }
    },
  };
}

test('source uses zero innerHTML/outerHTML for Trusted Types CSP safety', () => {
  assert.equal(/\binnerHTML\b|\bouterHTML\b/.test(SOURCE), false);
});

test('transparent body background does not falsely classify light mode as dark', () => {
  const { btn } = createHarness({
    bodyBg: 'rgba(0, 0, 0, 0)',
    htmlBg: 'rgba(0, 0, 0, 0)',
    prefersDark: false,
  });
  assert.equal(btn.style.color, 'rgba(60, 64, 67, 0.86)');
});

test('transparent body falls back to opaque html dark background', () => {
  const { btn } = createHarness({
    bodyBg: 'rgba(0, 0, 0, 0)',
    htmlBg: 'rgb(20, 22, 26)',
    prefersDark: false,
  });
  assert.equal(btn.style.color, 'rgba(232, 234, 237, 0.86)');
});

test('missing Fullscreen API keeps button in normal state without getting stuck', () => {
  const { btn } = createHarness({ hasRequestFullscreen: false });
  assert.equal(btn.dataset.fsState, 'normal');
  btn.dispatch('click');
  assert.equal(btn.dataset.fsState, 'normal');
  assert.equal(btn.title, '进入全屏');
});

test('clicking button toggles fullscreen enter and exit cleanly', () => {
  const harness = createHarness({ hasRequestFullscreen: true, hasExitFullscreen: true });
  assert.equal(harness.btn.dataset.fsState, 'normal');
  harness.btn.dispatch('click');
  assert.equal(harness.reqCalls, 1);
  assert.equal(harness.btn.dataset.fsState, 'fs');

  harness.flushBusy();
  harness.btn.dispatch('click');
  assert.equal(harness.exitCalls, 1);
  assert.equal(harness.btn.dataset.fsState, 'normal');
});
