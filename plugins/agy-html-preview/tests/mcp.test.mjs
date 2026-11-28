import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const PLUGIN_SRC_ROOT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const MCP_SERVER_PATH = join(PLUGIN_SRC_ROOT, 'mcp', 'server.mjs');

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function startMcpStdioClient({ workspaceDirs = [], dataDir = '' } = {}) {
  const args = [MCP_SERVER_PATH];
  if (dataDir) args.push('--data-dir', dataDir);
  for (const w of workspaceDirs) args.push('--workspace', w);

  const child = spawn(process.execPath, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const pending = new Map();
  let nextId = 1;
  let rootsToServe = workspaceDirs.map((d) => ({
    uri: pathToFileURL(d).href,
    name: 'workspace',
  }));

  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const msg = JSON.parse(trimmed);

    if (msg.id !== undefined && msg.method === 'roots/list') {
      child.stdin.write(
        JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { roots: rootsToServe } }) + '\n'
      );
      return;
    }

    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve: res, reject: rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectReq(new Error(`Timeout waiting for ${method}`));
      }, 5000);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolveReq(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectReq(err);
        },
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  return {
    request,
    notify,
    setRoots(dirs) {
      rootsToServe = dirs.map((d) => ({ uri: pathToFileURL(d).href, name: 'workspace' }));
    },
    async close() {
      rl.close();
      child.kill();
    },
  };
}

test('MCP App: stdio server exposes tools, ui:// resource, entrypoints, and safe asset inlining', async () => {
  const ws = createTempDir('agy-hp-mcp-ws-');
  const dataDir = createTempDir('agy-hp-mcp-data-');
  const client = startMcpStdioClient({ workspaceDirs: [ws], dataDir });

  try {
    mkdirSync(join(ws, 'sub'), { recursive: true });
    writeFileSync(join(ws, 'sub', 'style.css'), 'body { color: #38bdf8; }', 'utf8');
    writeFileSync(join(ws, 'sub', 'app.js'), 'console.log("ok");', 'utf8');
    // 1x1 transparent PNG
    writeFileSync(
      join(ws, 'sub', 'dot.png'),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64'
      )
    );
    const htmlPath = join(ws, 'sub', 'demo.html');
    writeFileSync(
      htmlPath,
      '<!doctype html><html><head><link rel="stylesheet" href="./style.css"></head><body><img src="./dot.png"><script src="./app.js"></script></body></html>',
      'utf8'
    );

    const init = await client.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: { roots: { listChanged: true } },
      clientInfo: { name: 'test-client', version: '1.0.0' },
    });
    assert.equal(init.serverInfo.name, 'agy-html-preview');
    assert.ok(init.capabilities.resources);
    assert.ok(init.capabilities.tools);
    client.notify('notifications/initialized', {});

    const toolsRes = await client.request('tools/list', {});
    const previewTool = toolsRes.tools.find((t) => t.name === 'preview_html');
    assert.ok(previewTool, 'preview_html tool must exist');
    assert.equal(previewTool._meta?.ui?.resourceUri, 'ui://agy-html-preview/viewer.html');
    assert.deepEqual(
      previewTool._meta?.['com.google.antigravity/ui']?.entrypoints?.map((e) => e.type),
      ['aux_pane', 'global']
    );

    const readTool = toolsRes.tools.find((t) => t.name === 'read_html_file');
    assert.deepEqual(readTool._meta?.ui?.visibility, ['app']);

    const resourcesRes = await client.request('resources/list', {});
    assert.equal(resourcesRes.resources.length, 1);
    assert.equal(resourcesRes.resources[0].mimeType, 'text/html;profile=mcp-app');

    const readResourceRes = await client.request('resources/read', {
      uri: 'ui://agy-html-preview/viewer.html',
    });
    assert.equal(readResourceRes.contents.length, 1);
    assert.equal(readResourceRes.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(readResourceRes.contents[0].text.length > 1000);
    assert.ok(Buffer.byteLength(readResourceRes.contents[0].text, 'utf8') < 10 * 1024 * 1024);

    // Entrypoint launch calls preview_html with {}
    const emptyLaunch = await client.request('tools/call', {
      name: 'preview_html',
      arguments: {},
    });
    assert.ok(!emptyLaunch.isError);
    assert.equal(emptyLaunch.structuredContent.selected.relPath, 'sub/demo.html');

    // Read with inlineAssets: true
    const inlined = await client.request('tools/call', {
      name: 'read_html_file',
      arguments: { rootId: 0, relPath: 'sub/demo.html', inlineAssets: true },
    });
    assert.ok(!inlined.isError);
    assert.equal(inlined.structuredContent.inlinedCount, 3);
    assert.match(inlined.structuredContent.content, /data-inlined-src="sub\/style\.css"/);
    assert.match(inlined.structuredContent.content, /data-inlined-src="sub\/app\.js"/);
    assert.match(inlined.structuredContent.content, /data:image\/png;base64,/);

    // Traversal must be rejected
    const trav = await client.request('tools/call', {
      name: 'read_html_file',
      arguments: { rootId: 0, relPath: '../../Windows/System32/drivers/etc/hosts' },
    });
    assert.equal(trav.isError, true);

    // Stat detects disk change
    const statBefore = await client.request('tools/call', {
      name: 'stat_html_file',
      arguments: { rootId: 0, relPath: 'sub/demo.html' },
    });
    assert.equal(statBefore.structuredContent.exists, true);
    await new Promise((r) => setTimeout(r, 30));
    writeFileSync(htmlPath, '<h1>Updated</h1>', 'utf8');
    const statAfter = await client.request('tools/call', {
      name: 'stat_html_file',
      arguments: { rootId: 0, relPath: 'sub/demo.html' },
    });
    assert.notEqual(statAfter.structuredContent.sizeBytes, statBefore.structuredContent.sizeBytes);
  } finally {
    await client.close();
    rmSync(ws, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
