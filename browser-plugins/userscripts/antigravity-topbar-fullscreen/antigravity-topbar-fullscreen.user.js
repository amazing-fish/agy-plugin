// ==UserScript==
// @name         Antigravity 顶栏全屏切换按钮
// @namespace    https://github.com/amazing-fish/agy-plugin
// @version      3.1.1
// @description  在 Antigravity 网页版顶部栏三个点（⋮）左侧增加轻巧、流畅的原生风格全屏切换按钮（兼容 Google Trusted Types CSP）
// @author       amazing-fish
// @license      MIT
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @homepageURL  https://github.com/amazing-fish/agy-plugin/tree/main/browser-plugins/userscripts/antigravity-topbar-fullscreen
// @downloadURL  https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-topbar-fullscreen/antigravity-topbar-fullscreen.user.js
// @updateURL    https://raw.githubusercontent.com/amazing-fish/agy-plugin/main/browser-plugins/userscripts/antigravity-topbar-fullscreen/antigravity-topbar-fullscreen.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const BTN_ID = 'agy-topbar-fs-btn';
  const BTN_SIZE = 28;
  const PATH_ENTER =
    'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3';
  const PATH_EXIT =
    'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7';

  let busy = false;
  let rafId = 0;

  const getFsEl = () =>
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement;

  function makeIcon(pathD) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.style.display = 'block';
    svg.style.pointerEvents = 'none';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  }

  function isDarkTheme() {
    try {
      const targets = [document.body, document.documentElement];
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        if (!target) continue;
        const bg = getComputedStyle(target).backgroundColor;
        const m = bg && bg.match(/[\d.]+/g);
        if (m && m.length >= 3 && !(m.length >= 4 && parseFloat(m[3]) === 0)) {
          return 0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2] < 128;
        }
      }
    } catch (_) {}
    return !!(
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  }

  function findMoreButton() {
    const nodes = document.querySelectorAll('button, [role="button"]');
    const vw = window.innerWidth;
    let bestLabeled = null;
    let bestRightmost = null;

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.id === BTN_ID) continue;
      const r = el.getBoundingClientRect();
      if (
        r.width < 18 ||
        r.width > 72 ||
        r.height < 18 ||
        r.height > 64 ||
        r.top < 0 ||
        r.top > 72 ||
        r.left < vw * 0.55 ||
        r.right > vw + 4
      ) {
        continue;
      }

      const label =
        (el.getAttribute('aria-label') || '') +
        ' ' +
        (el.getAttribute('title') || '');
      if (/more|menu|option|action|更多|菜单|选项/i.test(label)) {
        if (!bestLabeled || r.right > bestLabeled.right) {
          bestLabeled = r;
        }
      }
      if (!bestRightmost || r.right > bestRightmost.right) {
        bestRightmost = r;
      }
    }

    return bestLabeled || bestRightmost;
  }

  function setIconState(btn, isFs) {
    const state = isFs ? 'fs' : 'normal';
    if (btn.dataset.fsState === state) return;
    btn.dataset.fsState = state;
    btn.title = isFs ? '退出全屏' : '进入全屏';
    while (btn.firstChild) btn.removeChild(btn.firstChild);
    btn.appendChild(makeIcon(isFs ? PATH_EXIT : PATH_ENTER));
  }

  function syncThemeAndPosition(btn) {
    if (!btn) return;
    const dark = isDarkTheme();
    btn.style.color = dark
      ? 'rgba(232, 234, 237, 0.86)'
      : 'rgba(60, 64, 67, 0.86)';

    const moreRect = findMoreButton();
    let left, top;
    if (moreRect) {
      left = Math.max(8, Math.round(moreRect.left - BTN_SIZE - 4));
      top = Math.max(
        4,
        Math.round(moreRect.top + (moreRect.height - BTN_SIZE) / 2)
      );
    } else {
      left = Math.max(8, window.innerWidth - BTN_SIZE - 48);
      top = 10;
    }

    const leftPx = left + 'px';
    const topPx = top + 'px';
    if (btn.style.left !== leftPx) btn.style.left = leftPx;
    if (btn.style.top !== topPx) btn.style.top = topPx;
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      const btn = ensureButton();
      if (!btn) return;
      setIconState(btn, Boolean(getFsEl()));
      syncThemeAndPosition(btn);
    });
  }

  function toggleFullscreen(btn) {
    if (busy) return;
    const currentlyFs = Boolean(getFsEl());

    if (currentlyFs) {
      const exit =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen;
      if (!exit) {
        setIconState(btn, Boolean(getFsEl()));
        return;
      }
      busy = true;
      setTimeout(() => {
        busy = false;
      }, 260);
      setIconState(btn, false);
      try {
        Promise.resolve(exit.call(document)).catch(() => {
          setIconState(btn, Boolean(getFsEl()));
        });
      } catch (_) {
        setIconState(btn, Boolean(getFsEl()));
      }
      return;
    }

    const el = document.documentElement;
    const req =
      el &&
      (el.requestFullscreen ||
        el.webkitRequestFullscreen ||
        el.mozRequestFullScreen);
    if (!req) {
      setIconState(btn, false);
      return;
    }

    busy = true;
    setTimeout(() => {
      busy = false;
    }, 260);
    setIconState(btn, true);
    try {
      Promise.resolve(req.call(el)).catch(() => {
        setIconState(btn, Boolean(getFsEl()));
      });
    } catch (_) {
      setIconState(btn, Boolean(getFsEl()));
    }
  }

  function ensureButton() {
    let btn = document.getElementById(BTN_ID);
    if (btn) return btn;

    const parent = document.body || document.documentElement;
    if (!parent) return null;

    btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.setAttribute('aria-label', '切换全屏');
    Object.assign(btn.style, {
      position: 'fixed',
      zIndex: '2147483647',
      width: BTN_SIZE + 'px',
      height: BTN_SIZE + 'px',
      padding: '0',
      margin: '0',
      border: 'none',
      borderRadius: '50%',
      backgroundColor: 'transparent',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: 'pointer',
      touchAction: 'manipulation',
      WebkitTapHighlightColor: 'transparent',
      boxSizing: 'border-box',
      transition: 'transform 0.1s ease, background-color 0.12s ease',
    });

    btn.addEventListener('pointerdown', () => {
      btn.style.transform = 'scale(0.88)';
      btn.style.backgroundColor = 'rgba(128, 128, 128, 0.18)';
    });
    const resetPress = () => {
      btn.style.transform = 'scale(1)';
      btn.style.backgroundColor = 'transparent';
    };
    btn.addEventListener('pointerup', resetPress);
    btn.addEventListener('pointercancel', resetPress);
    btn.addEventListener('pointerleave', resetPress);

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleFullscreen(btn);
    });

    parent.appendChild(btn);
    setIconState(btn, Boolean(getFsEl()));
    syncThemeAndPosition(btn);
    return btn;
  }

  const onFsOrResize = () => {
    scheduleSync();
    setTimeout(scheduleSync, 180);
  };

  document.addEventListener('fullscreenchange', onFsOrResize);
  document.addEventListener('webkitfullscreenchange', onFsOrResize);
  document.addEventListener('mozfullscreenchange', onFsOrResize);
  window.addEventListener('resize', onFsOrResize);
  window.addEventListener('popstate', onFsOrResize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) onFsOrResize();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleSync);
  }
  if (window.matchMedia) {
    try {
      window
        .matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', scheduleSync);
    } catch (_) {}
  }

  ensureButton();
  setTimeout(scheduleSync, 250);
  setTimeout(scheduleSync, 800);
  setTimeout(scheduleSync, 1800);

  setInterval(() => {
    if (!document.getElementById(BTN_ID)) {
      scheduleSync();
    }
  }, 3000);
})();
