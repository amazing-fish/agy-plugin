import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { createServer } from 'node:http';
import {
  basename,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = resolve(fileURLToPath(new URL('.', import.meta.url)));
const INDEX_HTML_PATH = join(__dirname, 'index.html');

export const DEFAULT_MAX_HTML_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_RAW_BYTES = 25 * 1024 * 1024;
export const MAX_SCAN_RESULTS = 500;
export const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'dist']);

export const HTML_EXTENSIONS = new Set(['.html', '.htm']);

export const RAW_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

export const RAW_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'none'; object-src 'none'; frame-ancestors 'self';",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

function comparePathKey(p) {
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

export function isPathInside(rootRealPath, targetPath) {
  const rootKey = comparePathKey(rootRealPath);
  const targetKey = comparePathKey(targetPath);
  if (targetKey === rootKey) return true;
  const prefix = rootKey.endsWith(sep) ? rootKey : rootKey + sep;
  return targetKey.startsWith(prefix);
}

export function normalizeWorkspaceRoot(uriOrPath) {
  if (typeof uriOrPath !== 'string' || !uriOrPath.trim() || uriOrPath.includes('\0')) {
    return null;
  }
  const trimmed = uriOrPath.trim();
  let fsPath;
  let uri;
  try {
    if (/^file:/i.test(trimmed)) {
      fsPath = fileURLToPath(trimmed);
      uri = trimmed;
    } else {
      fsPath = resolve(trimmed);
      uri = pathToFileURL(fsPath).href;
    }
    const realPath = realpathSync(fsPath);
    const st = statSync(realPath);
    if (!st.isDirectory()) return null;
    return {
      uri,
      name: basename(realPath) || realPath,
      realPath,
    };
  } catch {
    return null;
  }
}

export function normalizeWorkspaceRoots(workspaceUris) {
  if (!Array.isArray(workspaceUris)) return [];
  const seen = new Set();
  const roots = [];
  for (const raw of workspaceUris) {
    const info = normalizeWorkspaceRoot(raw);
    if (!info) continue;
    const key = comparePathKey(info.realPath);
    if (seen.has(key)) continue;
    seen.add(key);
    roots.push({
      rootId: roots.length,
      ...info,
    });
  }
  return roots;
}

function hasUnsafePathPrefix(relPath) {
  if (typeof relPath !== 'string') return true;
  const trimmed = relPath.trim();
  if (!trimmed || trimmed.includes('\0')) return true;
  if (isAbsolute(trimmed)) return true;
  if (/^[a-zA-Z]:/.test(trimmed)) return true;
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return true;
  return false;
}

export function resolveSafeFile(rootRealPath, relPath) {
  if (!rootRealPath || typeof rootRealPath !== 'string') {
    return { ok: false, status: 400, error: 'Invalid workspace root' };
  }
  if (hasUnsafePathPrefix(relPath)) {
    return { ok: false, status: 403, error: 'Invalid or absolute path rejected' };
  }

  const normalizedInput = relPath.trim().replace(/[\\/]+/g, sep);
  const lexicalTarget = resolve(rootRealPath, normalizedInput);
  if (!isPathInside(rootRealPath, lexicalTarget) || comparePathKey(lexicalTarget) === comparePathKey(rootRealPath)) {
    return { ok: false, status: 403, error: 'Path escapes workspace root' };
  }

  let realFile;
  try {
    realFile = realpathSync(lexicalTarget);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      return { ok: false, status: 404, error: 'File not found' };
    }
    return { ok: false, status: 403, error: 'Unable to resolve path safely' };
  }

  if (!isPathInside(rootRealPath, realFile) || comparePathKey(realFile) === comparePathKey(rootRealPath)) {
    return { ok: false, status: 403, error: 'Symlink or junction escapes workspace root' };
  }

  let stat;
  try {
    stat = statSync(realFile);
  } catch {
    return { ok: false, status: 404, error: 'File not found' };
  }

  if (!stat.isFile()) {
    return { ok: false, status: 404, error: 'Target is not a file' };
  }

  const canonicalRel = relative(rootRealPath, realFile).split(sep).join('/');
  return {
    ok: true,
    realFile,
    relPath: canonicalRel,
    stat,
  };
}

export function scanHtmlFiles(workspaceUris, query = '', existingRoots = null) {
  const roots = existingRoots && existingRoots.length > 0 && (!workspaceUris || workspaceUris.length === 0)
    ? existingRoots
    : normalizeWorkspaceRoots(workspaceUris);

  const normalizedQuery = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const files = [];

  for (const root of roots) {
    const visitedDirs = new Set([comparePathKey(root.realPath)]);
    const stack = [root.realPath];

    while (stack.length > 0) {
      const currentDir = stack.pop();
      let entries;
      try {
        entries = readdirSync(currentDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          const dirPath = join(currentDir, entry.name);
          try {
            const realDir = realpathSync(dirPath);
            if (!isPathInside(root.realPath, realDir)) continue;
            const dirKey = comparePathKey(realDir);
            if (visitedDirs.has(dirKey)) continue;
            visitedDirs.add(dirKey);
            stack.push(realDir);
          } catch {
            continue;
          }
          continue;
        }

        let isFile = entry.isFile();
        const fullPath = join(currentDir, entry.name);
        if (!isFile && entry.isSymbolicLink()) {
          try {
            const realTarget = realpathSync(fullPath);
            if (!isPathInside(root.realPath, realTarget)) continue;
            isFile = statSync(realTarget).isFile();
          } catch {
            continue;
          }
        }
        if (!isFile) continue;

        const ext = extname(entry.name).toLowerCase();
        if (!HTML_EXTENSIONS.has(ext)) continue;

        try {
          const realFile = realpathSync(fullPath);
          if (!isPathInside(root.realPath, realFile)) continue;
          const st = statSync(realFile);
          if (!st.isFile()) continue;

          const relPath = relative(root.realPath, realFile).split(sep).join('/');
          if (
            normalizedQuery &&
            !relPath.toLowerCase().includes(normalizedQuery) &&
            !root.name.toLowerCase().includes(normalizedQuery)
          ) {
            continue;
          }

          files.push({
            rootId: root.rootId,
            rootName: root.name,
            relPath,
            name: entry.name,
            mtimeMs: st.mtimeMs,
            sizeBytes: st.size,
          });
        } catch {
          continue;
        }
      }
    }
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.relPath.localeCompare(b.relPath));

  return {
    roots: roots.map(({ rootId, uri, name }) => ({ rootId, uri, name })),
    fullRoots: roots,
    files: files.slice(0, MAX_SCAN_RESULTS),
    totalMatched: files.length,
  };
}

export function readHtmlFile(rootRealPath, relPath, maxBytes = DEFAULT_MAX_HTML_BYTES) {
  const resolved = resolveSafeFile(rootRealPath, relPath);
  if (!resolved.ok) return resolved;

  const ext = extname(resolved.realFile).toLowerCase();
  if (!HTML_EXTENSIONS.has(ext)) {
    return { ok: false, status: 403, error: 'Only .html and .htm files are allowed' };
  }

  if (resolved.stat.size > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`,
    };
  }

  try {
    const buf = readFileSync(resolved.realFile);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const content = buf.toString('utf8');
    return {
      ok: true,
      data: {
        relPath: resolved.relPath,
        content,
        mtimeMs: resolved.stat.mtimeMs,
        sizeBytes: resolved.stat.size,
        sha256,
      },
    };
  } catch {
    return { ok: false, status: 500, error: 'Failed to read file' };
  }
}

export function statHtmlFile(rootRealPath, relPath) {
  const resolved = resolveSafeFile(rootRealPath, relPath);
  if (!resolved.ok) {
    if (resolved.status === 404) {
      return {
        ok: true,
        data: { mtimeMs: 0, sizeBytes: 0, exists: false },
      };
    }
    return resolved;
  }

  return {
    ok: true,
    data: {
      mtimeMs: resolved.stat.mtimeMs,
      sizeBytes: resolved.stat.size,
      exists: true,
    },
  };
}

export function resolveTargetFile(roots, target, rootIdHint = null) {
  if (!Array.isArray(roots) || roots.length === 0) {
    return { ok: false, status: 400, error: 'No workspace root available' };
  }
  if (typeof target !== 'string' || !target.trim() || target.includes('\0')) {
    return { ok: false, status: 400, error: 'Missing target file parameter' };
  }

  const trimmed = target.trim();
  const looksLikeUriOrAbs = /^file:/i.test(trimmed) || isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed);

  if (looksLikeUriOrAbs) {
    let fsPath;
    try {
      fsPath = /^file:/i.test(trimmed) ? fileURLToPath(trimmed) : resolve(trimmed);
    } catch {
      return { ok: false, status: 403, error: 'Invalid file URI or path' };
    }

    let realTarget;
    try {
      realTarget = realpathSync(fsPath);
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        // Check whether the lexical path was even inside any workspace root.
        const inAnyRoot = roots.some((r) => isPathInside(r.realPath, fsPath));
        return {
          ok: false,
          status: inAnyRoot ? 404 : 403,
          error: inAnyRoot ? 'File not found' : 'Target path is outside workspace',
        };
      }
      return { ok: false, status: 403, error: 'Target path rejected' };
    }

    // Prefer longest matching workspace root if nested roots exist.
    const matchingRoots = roots
      .filter((r) => isPathInside(r.realPath, realTarget) && comparePathKey(r.realPath) !== comparePathKey(realTarget))
      .sort((a, b) => b.realPath.length - a.realPath.length);

    if (matchingRoots.length === 0) {
      return { ok: false, status: 403, error: 'Target path is outside workspace' };
    }

    const root = matchingRoots[0];
    const relPath = relative(root.realPath, realTarget).split(sep).join('/');
    const ext = extname(realTarget).toLowerCase();
    if (!HTML_EXTENSIONS.has(ext)) {
      return { ok: false, status: 403, error: 'Only .html and .htm files are supported' };
    }
    return {
      ok: true,
      data: { rootId: root.rootId, relPath },
    };
  }

  const orderedRoots = [];
  if (Number.isInteger(rootIdHint) && roots[rootIdHint]) {
    orderedRoots.push(roots[rootIdHint]);
  }
  for (const r of roots) {
    if (!orderedRoots.includes(r)) orderedRoots.push(r);
  }

  let saw403 = false;
  for (const root of orderedRoots) {
    const resolved = resolveSafeFile(root.realPath, trimmed);
    if (resolved.ok) {
      const ext = extname(resolved.realFile).toLowerCase();
      if (!HTML_EXTENSIONS.has(ext)) {
        return { ok: false, status: 403, error: 'Only .html and .htm files are supported' };
      }
      return {
        ok: true,
        data: { rootId: root.rootId, relPath: resolved.relPath },
      };
    }
    if (resolved.status === 403) saw403 = true;
  }

  return saw403
    ? { ok: false, status: 403, error: 'Path escapes workspace root' }
    : { ok: false, status: 404, error: 'File not found in workspace' };
}

export function serveRawAsset(roots, rootId, encodedRelPath, maxBytes = DEFAULT_MAX_RAW_BYTES) {
  const root = Array.isArray(roots) ? roots.find((r) => r.rootId === rootId) : null;
  if (!root) {
    return { ok: false, status: 404, error: 'Workspace root not found' };
  }

  let decodedRelPath;
  try {
    decodedRelPath = decodeURIComponent(encodedRelPath || '');
  } catch {
    return { ok: false, status: 400, error: 'Malformed asset path encoding' };
  }

  const resolved = resolveSafeFile(root.realPath, decodedRelPath);
  if (!resolved.ok) return resolved;

  const ext = extname(resolved.realFile).toLowerCase();
  const contentType = RAW_MIME_TYPES[ext];
  if (!contentType) {
    return { ok: false, status: 403, error: `Extension "${ext || '(none)'}" is not whitelisted` };
  }

  if (resolved.stat.size > maxBytes) {
    return { ok: false, status: 413, error: 'Asset exceeds maximum allowed size' };
  }

  try {
    const body = readFileSync(resolved.realFile);
    return {
      ok: true,
      status: 200,
      contentType,
      headers: { ...RAW_SECURITY_HEADERS },
      body,
    };
  } catch {
    return { ok: false, status: 500, error: 'Failed to read asset' };
  }
}

export function openExternalHtml(rootRealPath, relPath) {
  const resolved = resolveSafeFile(rootRealPath, relPath);
  if (!resolved.ok) return resolved;

  const ext = extname(resolved.realFile).toLowerCase();
  if (!HTML_EXTENSIONS.has(ext)) {
    return { ok: false, status: 403, error: 'Only .html and .htm files can be opened externally' };
  }

  // Ensure path is not a weird symlink-laced path; resolved.realFile is already canonical.
  if (!existsSync(resolved.realFile) || lstatSync(resolved.realFile).isDirectory()) {
    return { ok: false, status: 404, error: 'File not found' };
  }

  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '', resolved.realFile], {
        shell: false,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [resolved.realFile], {
        shell: false,
        detached: true,
        stdio: 'ignore',
      });
    } else {
      child = spawn('xdg-open', [resolved.realFile], {
        shell: false,
        detached: true,
        stdio: 'ignore',
      });
    }
    child.unref();
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: `Failed to launch browser: ${err.message}` };
  }
}

function readIndexHtml() {
  return readFileSync(INDEX_HTML_PATH, 'utf8');
}

function handleRawHttpRequest(reqUrlPathname, roots, res) {
  const rest = reqUrlPathname.slice('/api/raw/'.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid raw asset path' }));
    return true;
  }

  const rootIdStr = rest.slice(0, slashIdx);
  const rootId = Number(rootIdStr);
  if (!Number.isInteger(rootId) || rootId < 0) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid workspace root ID' }));
    return true;
  }

  const encodedRel = rest.slice(slashIdx + 1);
  const result = serveRawAsset(roots, rootId, encodedRel);
  if (!result.ok) {
    res.writeHead(result.status, {
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify({ error: result.error }));
    return true;
  }

  res.writeHead(result.status, {
    'Content-Type': result.contentType,
    ...result.headers,
  });
  res.end(result.body);
  return true;
}

function createApiController(initialWorkspaceDirs = []) {
  let activeRoots = normalizeWorkspaceRoots(initialWorkspaceDirs);

  function ensureRoots(workspaceUris) {
    if (Array.isArray(workspaceUris) && workspaceUris.length > 0) {
      activeRoots = normalizeWorkspaceRoots(workspaceUris);
    }
    return activeRoots;
  }

  function getRoot(rootId, workspaceUris) {
    const roots = ensureRoots(workspaceUris);
    const id = Number(rootId);
    if (!Number.isInteger(id)) return null;
    return roots.find((r) => r.rootId === id) || null;
  }

  return {
    getRoots: () => activeRoots,
    handleFiles(data = {}) {
      const roots = ensureRoots(data.workspaceUris);
      const scan = scanHtmlFiles(
        roots.map((r) => r.uri),
        typeof data.query === 'string' ? data.query : '',
        roots
      );
      activeRoots = scan.fullRoots;
      return {
        status: 200,
        body: { roots: scan.roots, files: scan.files, hostPlatform: process.platform },
      };
    },
    handleResolve(data = {}) {
      const roots = ensureRoots(data.workspaceUris);
      const hint = Number.isInteger(Number(data.rootId)) ? Number(data.rootId) : null;
      const res = resolveTargetFile(roots, data.target, hint);
      if (!res.ok) return { status: res.status, body: { error: res.error } };
      return { status: 200, body: res.data };
    },
    handleRead(data = {}) {
      const root = getRoot(data.rootId, data.workspaceUris);
      if (!root) return { status: 404, body: { error: 'Workspace root not found' } };
      const res = readHtmlFile(root.realPath, data.relPath);
      if (!res.ok) return { status: res.status, body: { error: res.error } };
      return { status: 200, body: res.data };
    },
    handleStat(data = {}) {
      const root = getRoot(data.rootId, data.workspaceUris);
      if (!root) return { status: 404, body: { error: 'Workspace root not found' } };
      const res = statHtmlFile(root.realPath, data.relPath);
      if (!res.ok) return { status: res.status, body: { error: res.error } };
      return { status: 200, body: res.data };
    },
    handleOpenExternal(data = {}) {
      const root = getRoot(data.rootId, data.workspaceUris);
      if (!root) return { status: 404, body: { error: 'Workspace root not found' } };
      const res = openExternalHtml(root.realPath, data.relPath);
      if (!res.ok) return { status: res.status, body: { error: res.error } };
      return { status: 200, body: res.data };
    },
  };
}

function buildStandalonePreloadJs(workspaceUris) {
  return `(function() {
  const uris = ${JSON.stringify(workspaceUris)};
  const listeners = new Set();
  const sentMessages = [];
  window.__standaloneSentMessages = sentMessages;
  window.sidecar = {
    conversationId: 'standalone-session',
    fetch(url, options = {}) {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      return fetch(url, { ...options, headers });
    },
    async getWorkspaceUris() {
      return [...uris];
    },
    onWorkspaceChange(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      queueMicrotask(() => { if (listeners.has(fn)) fn([...uris]); });
      return () => listeners.delete(fn);
    },
    agent: {
      async sendMessage(message) {
        sentMessages.push({ message, timestamp: Date.now() });
        return { ok: true, standalone: true, message };
      }
    },
    ui: {
      toggleAuxPane() {},
      toggleConversation() {},
      addArtifactComment() {}
    },
    auth: {
      requestCredentialRefresh() {}
    }
  };
})();\n`;
}

export async function createStandaloneServer({ workspaceDirs = [], port = 0 } = {}) {
  const controller = createApiController(workspaceDirs);
  const workspaceUris = controller.getRoots().map((r) => r.uri);

  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'GET' && url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(readIndexHtml());
      return;
    }

    if (req.method === 'GET' && url.pathname === '/preload.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(buildStandalonePreloadJs(workspaceUris));
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/raw/')) {
      handleRawHttpRequest(url.pathname, controller.getRoots(), res);
      return;
    }

    const routes = {
      '/api/files': controller.handleFiles,
      '/api/resolve': controller.handleResolve,
      '/api/read': controller.handleRead,
      '/api/stat': controller.handleStat,
      '/api/open-external': controller.handleOpenExternal,
    };

    if (req.method === 'POST' && routes[url.pathname]) {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1024 * 1024) req.destroy();
      });
      req.on('end', () => {
        let data = {};
        try {
          if (body.trim()) data = JSON.parse(body);
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid JSON body' }));
          return;
        }
        const out = routes[url.pathname](data);
        res.writeHead(out.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out.body));
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, '127.0.0.1', () => resolveListen());
  });

  const addr = server.address();
  return {
    server,
    port: addr.port,
    url: `http://127.0.0.1:${addr.port}/`,
    close: () => new Promise((resolveClose) => server.close(() => resolveClose())),
  };
}

async function startSidecarMode() {
  const { SidecarApp, Response } = await import('sidecar_sdk');
  const app = new SidecarApp();
  const controller = createApiController([]);

  const toResponse = (out) =>
    new Response(JSON.stringify(out.body), {
      status: out.status,
      contentType: 'application/json',
    });

  app.page('/', () => readIndexHtml());
  app.api('/favicon.ico', () => new Response('', { status: 204, contentType: 'image/x-icon' }), 'GET');
  app.api('/api/files', (data) => toResponse(controller.handleFiles(data)), 'POST');
  app.api('/api/resolve', (data) => toResponse(controller.handleResolve(data)), 'POST');
  app.api('/api/read', (data) => toResponse(controller.handleRead(data)), 'POST');
  app.api('/api/stat', (data) => toResponse(controller.handleStat(data)), 'POST');
  app.api('/api/open-external', (data) => toResponse(controller.handleOpenExternal(data)), 'POST');

  const server = await app.run();
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Wrap request listener so wildcard GET /api/raw/:rootId/* is handled alongside SidecarApp exact routes.
  const sdkListeners = server.listeners('request').slice();
  server.removeAllListeners('request');
  server.on('request', (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname.startsWith('/api/raw/')) {
        handleRawHttpRequest(url.pathname, controller.getRoots(), res);
        return;
      }
    } catch {
      // Fall through to SDK handlers.
    }
    for (const listener of sdkListeners) {
      listener.call(server, req, res);
    }
  });
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  let standalone = false;
  let port = 0;
  const workspaces = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--standalone') {
      standalone = true;
    } else if (a === '--port' && args[i + 1]) {
      port = Number(args[i + 1]) || 0;
      i += 1;
    } else if (a === '--workspace' && args[i + 1]) {
      workspaces.push(args[i + 1]);
      i += 1;
    }
  }
  return { standalone, port, workspaces };
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const cli = parseCliArgs(process.argv);
  const hasSidecarEnv = Boolean(
    process.env.ANTIGRAVITY_LS_ADDRESS &&
      process.env.ANTIGRAVITY_CSRF_TOKEN &&
      process.env.ANTIGRAVITY_SIDECAR_WEB_PORT
  );

  if (!cli.standalone && hasSidecarEnv) {
    startSidecarMode().catch((err) => {
      console.error('[agy-html-preview] failed to start sidecar mode:', err);
      process.exit(1);
    });
  } else {
    const dirs = cli.workspaces.length > 0 ? cli.workspaces : [process.cwd()];
    createStandaloneServer({ workspaceDirs: dirs, port: cli.port })
      .then((inst) => {
        console.log(`[agy-html-preview] standalone listening at ${inst.url}`);
      })
      .catch((err) => {
        console.error('[agy-html-preview] failed to start standalone server:', err);
        process.exit(1);
      });
  }
}
