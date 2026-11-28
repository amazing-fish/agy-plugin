import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  installPlugin,
  uninstallPlugin,
  validatePlugin,
} from '../scripts/install.mjs';
import {
  createStandaloneServer,
  normalizeWorkspaceRoots,
  readHtmlFile,
  resolveSafeFile,
  resolveTargetFile,
  scanHtmlFiles,
  serveRawAsset,
  statHtmlFile,
} from '../sidecars/viewer/server.mjs';

const PLUGIN_SRC_ROOT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('AC-01: source manifests have no UTF-8 BOM, use LF, and pass strict schema validation', () => {
  const result = validatePlugin(PLUGIN_SRC_ROOT);
  assert.equal(result.ok, true, `Validation errors: ${result.errors.join('; ')}`);

  const pkg = JSON.parse(readFileSync(join(PLUGIN_SRC_ROOT, 'plugin.json'), 'utf8'));
  assert.equal(pkg.version, '1.2.0');

  for (const rel of ['plugin.json', 'sidecars/viewer/sidecar.json', 'rules/AGENTS.md']) {
    const raw = readFileSync(join(PLUGIN_SRC_ROOT, rel));
    assert.equal(
      raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf,
      false,
      `${rel} must not contain UTF-8 BOM`
    );
    assert.equal(raw.toString('utf8').includes('\r\n'), false, `${rel} must use LF line endings`);
  }
});

test('AC-02: scanHtmlFiles skips ignored dirs, sorts by mtimeMs desc, and handles file:// URIs', () => {
  const ws = createTempDir('agy-hp-scan-');
  try {
    mkdirSync(join(ws, 'reports'), { recursive: true });
    mkdirSync(join(ws, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(ws, '.git'), { recursive: true });
    mkdirSync(join(ws, 'dist'), { recursive: true });
    mkdirSync(join(ws, '.venv'), { recursive: true });

    const oldFile = join(ws, 'old.htm');
    const newFile = join(ws, 'reports', 'briefing.html');
    writeFileSync(oldFile, '<h1>Old</h1>', 'utf8');
    writeFileSync(newFile, '<h1>New</h1>', 'utf8');
    writeFileSync(join(ws, 'node_modules', 'pkg', 'ignore.html'), '<p>x</p>', 'utf8');
    writeFileSync(join(ws, '.git', 'ignore.html'), '<p>x</p>', 'utf8');
    writeFileSync(join(ws, 'dist', 'ignore.html'), '<p>x</p>', 'utf8');
    writeFileSync(join(ws, '.venv', 'ignore.html'), '<p>x</p>', 'utf8');

    const nowSec = Date.now() / 1000;
    utimesSync(oldFile, nowSec - 120, nowSec - 120);
    utimesSync(newFile, nowSec, nowSec);

    const uri = pathToFileURL(ws).href;
    const scan = scanHtmlFiles([uri]);
    assert.equal(scan.roots.length, 1);
    assert.equal(scan.files.length, 2);
    assert.equal(scan.files[0].relPath, 'reports/briefing.html');
    assert.equal(scan.files[1].relPath, 'old.htm');

    const filtered = scanHtmlFiles([uri], 'brief');
    assert.equal(filtered.files.length, 1);
    assert.equal(filtered.files[0].relPath, 'reports/briefing.html');

    const resolvedByUri = resolveTargetFile(scan.fullRoots, pathToFileURL(newFile).href);
    assert.equal(resolvedByUri.ok, true);
    assert.equal(resolvedByUri.data.relPath, 'reports/briefing.html');

    const cjkDir = join(ws, '中文 目录');
    mkdirSync(cjkDir, { recursive: true });
    const cjkFile = join(cjkDir, '测试 报告.html');
    writeFileSync(cjkFile, '<h1>CJK</h1>', 'utf8');
    const cjkScan = scanHtmlFiles([pathToFileURL(ws).href]);
    const cjkMatch = cjkScan.files.find((f) => f.relPath === '中文 目录/测试 报告.html');
    assert.ok(cjkMatch, 'Expected CJK + space HTML file to be discovered');
    const resolvedCjk = resolveTargetFile(cjkScan.fullRoots, pathToFileURL(cjkFile).href);
    assert.equal(resolvedCjk.ok, true);
    assert.equal(resolvedCjk.data.relPath, '中文 目录/测试 报告.html');
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('AC-06: blocks path traversal, absolute paths, non-whitelisted extensions, and symlink escapes', () => {
  const ws = createTempDir('agy-hp-sec-');
  const outside = createTempDir('agy-hp-out-');
  try {
    mkdirSync(join(ws, 'sub'), { recursive: true });
    writeFileSync(join(ws, 'sub', 'page.html'), '<h1>ok</h1>', 'utf8');
    writeFileSync(join(ws, 'sub', 'style.css'), 'body { color: red; }', 'utf8');
    writeFileSync(join(ws, 'sub', '.env'), 'SECRET=1', 'utf8');
    const outsideHtml = join(outside, 'secret.html');
    writeFileSync(outsideHtml, '<h1>outside</h1>', 'utf8');

    const roots = normalizeWorkspaceRoots([ws]);
    const rootReal = roots[0].realPath;

    // Traversal attack from spec AC-06
    const trav = resolveSafeFile(rootReal, '../../Windows/System32/drivers/etc/hosts');
    assert.equal(trav.ok, false);
    assert.equal(trav.status, 403);

    const absAttempt = resolveSafeFile(rootReal, 'C:\\Windows\\win.ini');
    assert.equal(absAttempt.ok, false);
    assert.equal(absAttempt.status, 403);

    const uncAttempt = resolveSafeFile(rootReal, '\\\\server\\share\\file.html');
    assert.equal(uncAttempt.ok, false);
    assert.equal(uncAttempt.status, 403);

    const outsideResolve = resolveTargetFile(roots, outsideHtml);
    assert.equal(outsideResolve.ok, false);
    assert.equal(outsideResolve.status, 403);

    // Raw asset whitelist + CSP / nosniff headers
    const cssRes = serveRawAsset(roots, 0, 'sub/style.css');
    assert.equal(cssRes.ok, true);
    assert.equal(cssRes.contentType, 'text/css; charset=utf-8');
    assert.equal(cssRes.headers['X-Content-Type-Options'], 'nosniff');
    assert.match(cssRes.headers['Content-Security-Policy'], /connect-src 'none'/);

    const envRes = serveRawAsset(roots, 0, 'sub/.env');
    assert.equal(envRes.ok, false);
    assert.equal(envRes.status, 403);

    // Attempt symlink escape test if OS privileges allow symlink creation
    let symlinkCreated = false;
    const linkPath = join(ws, 'sub', 'escape.html');
    try {
      symlinkSync(outsideHtml, linkPath, 'file');
      symlinkCreated = true;
    } catch {
      // Windows without Developer Mode may disallow file symlinks; skip gracefully.
    }
    if (symlinkCreated) {
      const symCheck = resolveSafeFile(rootReal, 'sub/escape.html');
      assert.equal(symCheck.ok, false);
      assert.equal(symCheck.status, 403);
    }
  } finally {
    rmSync(ws, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('AC-05 & HTTP API: standalone server serves routes and statHtmlFile detects updates', async () => {
  const ws = createTempDir('agy-hp-http-');
  let srv;
  try {
    const filePath = join(ws, 'demo.html');
    writeFileSync(filePath, '<html><body>v1</body></html>', 'utf8');

    srv = await createStandaloneServer({ workspaceDirs: [ws], port: 0 });

    const homeRes = await fetch(srv.url);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /<script src="preload\.js"><\/script>/);
    assert.match(homeHtml, /resolveSidecarUrl/);
    assert.match(homeHtml, /isRemoteWebClient/);
    assert.match(homeHtml, /touch-action:\s*none/);
    assert.match(homeHtml, /id="btn-export-html"/);

    const filesRes = await fetch(`${srv.url}api/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(filesRes.status, 200);
    const filesJson = await filesRes.json();
    assert.equal(filesJson.files.length, 1);
    assert.equal(filesJson.files[0].relPath, 'demo.html');
    assert.equal(filesJson.hostPlatform, process.platform);

    const readRes = await fetch(`${srv.url}api/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rootId: 0, relPath: 'demo.html' }),
    });
    assert.equal(readRes.status, 200);
    const readJson = await readRes.json();
    assert.match(readJson.content, /v1/);

    const travRes = await fetch(`${srv.url}api/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rootId: 0, relPath: '../../Windows/System32/drivers/etc/hosts' }),
    });
    assert.equal(travRes.status, 403);

    const rawRes = await fetch(`${srv.url}api/raw/0/demo.html`);
    assert.equal(rawRes.status, 200);
    assert.equal(rawRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(rawRes.headers.get('content-security-policy') || '', /connect-src 'none'/);

    const beforeStat = statHtmlFile(normalizeWorkspaceRoots([ws])[0].realPath, 'demo.html');
    assert.equal(beforeStat.data.exists, true);

    await new Promise((r) => setTimeout(r, 40));
    writeFileSync(filePath, '<html><body>v2-updated</body></html>', 'utf8');
    const afterStat = statHtmlFile(normalizeWorkspaceRoots([ws])[0].realPath, 'demo.html');
    assert.equal(afterStat.data.exists, true);
    assert.notEqual(afterStat.data.sizeBytes, beforeStat.data.sizeBytes);

    const readJsonDirect = readHtmlFile(normalizeWorkspaceRoots([ws])[0].realPath, 'demo.html');
    assert.match(readJsonDirect.data.content, /v2-updated/);
  } finally {
    if (srv) await srv.close();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('AC-07: installPlugin, validatePlugin, and uninstallPlugin cleanly manage target directory', () => {
  const scratchParent = createTempDir('agy-hp-inst-');
  const target = join(scratchParent, 'agy-html-preview');
  try {
    const inst = installPlugin(target, PLUGIN_SRC_ROOT);
    assert.equal(inst.ok, true);
    assert.equal(existsSync(join(target, 'plugin.json')), true);
    assert.equal(existsSync(join(target, 'sidecars', 'viewer', 'server.mjs')), true);

    const val = validatePlugin(target);
    assert.equal(val.ok, true, `Errors: ${val.errors.join('; ')}`);

    const uninst = uninstallPlugin(target);
    assert.equal(uninst.ok, true);
    assert.equal(uninst.existed, true);
    assert.equal(existsSync(target), false);
  } finally {
    rmSync(scratchParent, { recursive: true, force: true });
  }
});
