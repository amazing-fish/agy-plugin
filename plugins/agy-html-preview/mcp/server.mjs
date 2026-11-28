import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, posix, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MAX_HTML_BYTES,
  HTML_EXTENSIONS,
  RAW_MIME_TYPES,
  normalizeWorkspaceRoots,
  readHtmlFile,
  resolveSafeFile,
  resolveTargetFile,
  scanHtmlFiles,
  statHtmlFile,
} from '../sidecars/viewer/server.mjs';

const __dirname = resolve(fileURLToPath(new URL('.', import.meta.url)));
const APP_HTML_PATH = join(__dirname, 'app.html');
const UI_RESOURCE_URI = 'ui://agy-html-preview/viewer.html';
const UI_MIME_TYPE = 'text/html;profile=mcp-app';
const MAX_RESOURCE_BYTES = 10 * 1024 * 1024;
const MAX_INLINED_TOTAL_BYTES = 8 * 1024 * 1024;

function isExternalOrSpecialRef(ref) {
  return /^(?:https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(ref);
}

function resolveCandidateRelPath(htmlRelPath, rawRef) {
  const cleaned = String(rawRef || '').split(/[?#]/)[0].trim();
  if (!cleaned || isExternalOrSpecialRef(cleaned)) return null;
  if (cleaned.startsWith('/')) {
    return cleaned.replace(/^\/+/, '');
  }
  const htmlDir = posix.dirname(String(htmlRelPath || '').replace(/\\/g, '/'));
  const base = htmlDir === '.' ? '' : htmlDir;
  const combined = base ? `${base}/${cleaned}` : cleaned;
  const normalized = posix.normalize(combined);
  if (normalized === '..' || normalized.startsWith('../')) {
    return null;
  }
  return normalized.replace(/^\/+/, '');
}

function getAttrValue(attrs, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

export function inlineLocalAssets(rootRealPath, htmlRelPath, rawHtml, maxTotalBytes = MAX_INLINED_TOTAL_BYTES) {
  let content = String(rawHtml || '');
  let totalBytes = Buffer.byteLength(content, 'utf8');
  let inlinedCount = 0;

  // 1. Inline relative <link rel="stylesheet" href="...">
  content = content.replace(/<link\b([^>]*)>/gi, (fullMatch, attrs) => {
    const rel = getAttrValue(attrs, 'rel').toLowerCase();
    const href = getAttrValue(attrs, 'href');
    if (!rel.split(/\s+/).includes('stylesheet') || !href) return fullMatch;

    const cand = resolveCandidateRelPath(htmlRelPath, href);
    if (!cand) return fullMatch;

    const resolved = resolveSafeFile(rootRealPath, cand);
    if (!resolved.ok || extname(resolved.realFile).toLowerCase() !== '.css') return fullMatch;
    if (totalBytes + resolved.stat.size > maxTotalBytes) return fullMatch;

    try {
      const cssText = readFileSync(resolved.realFile, 'utf8').replace(/<\/style/gi, '<\\/style');
      totalBytes += resolved.stat.size;
      inlinedCount += 1;
      return `<style data-inlined-src="${cand.replace(/"/g, '&quot;')}">\n${cssText}\n</style>`;
    } catch {
      return fullMatch;
    }
  });

  // 2. Inline relative <script src="..."></script>
  content = content.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (fullMatch, attrs, inner) => {
    if (String(inner || '').trim()) return fullMatch;
    const src = getAttrValue(attrs, 'src');
    if (!src) return fullMatch;

    const cand = resolveCandidateRelPath(htmlRelPath, src);
    if (!cand) return fullMatch;

    const resolved = resolveSafeFile(rootRealPath, cand);
    const ext = extname(resolved.realFile || '').toLowerCase();
    if (!resolved.ok || (ext !== '.js' && ext !== '.mjs')) return fullMatch;
    if (totalBytes + resolved.stat.size > maxTotalBytes) return fullMatch;

    try {
      const jsText = readFileSync(resolved.realFile, 'utf8').replace(/<\/script/gi, '<\\/script');
      totalBytes += resolved.stat.size;
      inlinedCount += 1;
      const typeAttr = getAttrValue(attrs, 'type');
      const typePart = typeAttr ? ` type="${typeAttr.replace(/"/g, '&quot;')}"` : '';
      return `<script${typePart} data-inlined-src="${cand.replace(/"/g, '&quot;')}">\n${jsText}\n</script>`;
    } catch {
      return fullMatch;
    }
  });

  // 3. Inline relative <img src="..."> as data: URI
  content = content.replace(/<img\b([^>]*)>/gi, (fullMatch, attrs) => {
    const src = getAttrValue(attrs, 'src');
    if (!src) return fullMatch;

    const cand = resolveCandidateRelPath(htmlRelPath, src);
    if (!cand) return fullMatch;

    const resolved = resolveSafeFile(rootRealPath, cand);
    if (!resolved.ok) return fullMatch;
    const ext = extname(resolved.realFile).toLowerCase();
    const mime = RAW_MIME_TYPES[ext];
    if (!mime || !mime.startsWith('image/')) return fullMatch;
    if (totalBytes + resolved.stat.size > maxTotalBytes) return fullMatch;

    try {
      const b64 = readFileSync(resolved.realFile).toString('base64');
      totalBytes += resolved.stat.size;
      inlinedCount += 1;
      const dataUri = `data:${mime};base64,${b64}`;
      const replaced = attrs.replace(
        /(\bsrc\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
        (_, prefix) => `${prefix}"${dataUri}"`
      );
      return `<img${replaced}>`;
    } catch {
      return fullMatch;
    }
  });

  return { content, inlinedCount };
}

function loadPersistedWorkspaces(stateFilePath) {
  if (!stateFilePath || !existsSync(stateFilePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(stateFilePath, 'utf8'));
    return Array.isArray(parsed?.workspacePaths) ? parsed.workspacePaths : [];
  } catch {
    return [];
  }
}

function savePersistedWorkspaces(stateFilePath, workspacePaths) {
  if (!stateFilePath) return;
  try {
    mkdirSync(dirname(stateFilePath), { recursive: true });
    writeFileSync(stateFilePath, JSON.stringify({ workspacePaths }, null, 2), 'utf8');
  } catch (err) {
    process.stderr.write(`[agy-html-preview-mcp] failed to save state: ${err.message}\n`);
  }
}

export function createMcpDispatcher({
  dataDir = '',
  initialWorkspaces = [],
  appHtmlPath = APP_HTML_PATH,
  requestClientRoots = null,
} = {}) {
  const stateFilePath = dataDir ? join(dataDir, 'state.json') : '';
  let clientRootUris = [];
  let savedWorkspaces = loadPersistedWorkspaces(stateFilePath);
  let activeRoots = normalizeWorkspaceRoots([...initialWorkspaces, ...savedWorkspaces]);
  let clientSupportsRoots = false;

  function mergeAndRefreshRoots(extraWorkspacePaths = []) {
    const combined = [
      ...clientRootUris,
      ...savedWorkspaces,
      ...initialWorkspaces,
      ...(Array.isArray(extraWorkspacePaths) ? extraWorkspacePaths : []),
    ];
    if (combined.length > 0) {
      activeRoots = normalizeWorkspaceRoots(combined);
    }
    return activeRoots;
  }

  async function syncClientRootsIfSupported() {
    if (!clientSupportsRoots || typeof requestClientRoots !== 'function') return;
    try {
      const roots = await requestClientRoots();
      if (Array.isArray(roots)) {
        clientRootUris = roots
          .map((r) => (typeof r === 'string' ? r : r?.uri))
          .filter((u) => typeof u === 'string' && u.trim());
        mergeAndRefreshRoots();
      }
    } catch {
      // Ignore client roots errors and fall back to saved/explicit workspaces.
    }
  }

  const TOOLS = [
    {
      name: 'preview_html',
      description:
        'Open the interactive HTML Preview / Source / Split viewer for any workspace .html or .htm file (works on both Antigravity Web Remote Control and Desktop App).',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description:
              'Optional relative path, absolute path, or file:// URI to a workspace .html/.htm file. Defaults to the latest modified HTML file.',
          },
          workspacePath: {
            type: 'string',
            description:
              'Optional workspace directory path or file:// URI to scan if MCP roots are empty.',
          },
          mode: {
            type: 'string',
            enum: ['preview', 'source', 'split'],
            description: 'Optional initial view mode (preview, source, or split).',
          },
        },
        additionalProperties: false,
      },
      _meta: {
        ui: {
          resourceUri: UI_RESOURCE_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'HTML Preview (MCP)' },
            { type: 'global', title: 'HTML Preview' },
          ],
        },
      },
    },
    {
      name: 'list_html_files',
      description: 'List .html and .htm files across active workspace roots.',
      inputSchema: {
        type: 'object',
        properties: {
          workspacePaths: {
            type: 'array',
            items: { type: 'string' },
          },
          query: { type: 'string' },
        },
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'read_html_file',
      description: 'Read a workspace HTML file, optionally inlining safe local relative assets.',
      inputSchema: {
        type: 'object',
        properties: {
          rootId: { type: 'integer' },
          relPath: { type: 'string' },
          inlineAssets: { type: 'boolean' },
        },
        required: ['rootId', 'relPath'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'stat_html_file',
      description: 'Check file modification time and size for live Watch refresh.',
      inputSchema: {
        type: 'object',
        properties: {
          rootId: { type: 'integer' },
          relPath: { type: 'string' },
        },
        required: ['rootId', 'relPath'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'set_workspaces',
      description: 'Register and persist local workspace directories for HTML scanning.',
      inputSchema: {
        type: 'object',
        properties: {
          workspacePaths: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['workspacePaths'],
        additionalProperties: false,
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
  ];

  function toolError(message) {
    return {
      isError: true,
      content: [{ type: 'text', text: message }],
    };
  }

  async function callTool(name, args = {}) {
    if (name === 'preview_html') {
      await syncClientRootsIfSupported();
      const extraPaths = [];
      if (typeof args.workspacePath === 'string' && args.workspacePath.trim()) {
        extraPaths.push(args.workspacePath.trim());
      } else if (typeof args.filePath === 'string' && args.filePath.trim()) {
        // If user passes an absolute file path with no workspace roots yet, infer parent dir only if valid HTML?
        // Only register explicit workspacePath or active roots so workspace boundary stays strict!
      }
      const roots = mergeAndRefreshRoots(extraPaths);
      const scan = scanHtmlFiles(
        roots.map((r) => r.uri),
        '',
        roots
      );
      activeRoots = scan.fullRoots;

      let selected = null;
      if (typeof args.filePath === 'string' && args.filePath.trim()) {
        const resolved = resolveTargetFile(activeRoots, args.filePath.trim());
        if (!resolved.ok) {
          return toolError(resolved.error);
        }
        selected =
          scan.files.find(
            (f) => f.rootId === resolved.data.rootId && f.relPath === resolved.data.relPath
          ) || {
            rootId: resolved.data.rootId,
            rootName: scan.roots[resolved.data.rootId]?.name || '',
            relPath: resolved.data.relPath,
            mtimeMs: 0,
            sizeBytes: 0,
          };
      } else if (scan.files.length > 0) {
        selected = scan.files[0];
      }

      const mode =
        args.mode === 'preview' || args.mode === 'source' || args.mode === 'split'
          ? args.mode
          : 'preview';

      const summary = selected
        ? `Opened HTML Preview for ${selected.relPath} (${scan.files.length} HTML file(s) found in workspace).`
        : scan.roots.length === 0
          ? 'Opened HTML Preview. No workspace root detected yet; add a workspace folder inside the viewer.'
          : 'Opened HTML Preview. No .html or .htm files found in the active workspace.';

      return {
        content: [{ type: 'text', text: summary }],
        structuredContent: {
          roots: scan.roots,
          files: scan.files,
          selected,
          mode,
          hostPlatform: process.platform,
        },
      };
    }

    if (name === 'list_html_files') {
      await syncClientRootsIfSupported();
      const roots = mergeAndRefreshRoots(args.workspacePaths);
      const scan = scanHtmlFiles(
        roots.map((r) => r.uri),
        typeof args.query === 'string' ? args.query : '',
        roots
      );
      activeRoots = scan.fullRoots;
      return {
        content: [{ type: 'text', text: `Found ${scan.files.length} HTML file(s).` }],
        structuredContent: {
          roots: scan.roots,
          files: scan.files,
          hostPlatform: process.platform,
        },
      };
    }

    if (name === 'set_workspaces') {
      const requested = Array.isArray(args.workspacePaths) ? args.workspacePaths : [];
      const normalized = normalizeWorkspaceRoots(requested);
      savedWorkspaces = normalized.map((r) => r.uri);
      savePersistedWorkspaces(stateFilePath, savedWorkspaces);
      const roots = mergeAndRefreshRoots();
      const scan = scanHtmlFiles(
        roots.map((r) => r.uri),
        '',
        roots
      );
      activeRoots = scan.fullRoots;
      return {
        content: [{ type: 'text', text: `Updated ${scan.roots.length} workspace root(s).` }],
        structuredContent: {
          roots: scan.roots,
          files: scan.files,
          hostPlatform: process.platform,
        },
      };
    }

    if (name === 'read_html_file') {
      const root = activeRoots.find((r) => r.rootId === Number(args.rootId));
      if (!root) return toolError('Workspace root not found');
      const res = readHtmlFile(root.realPath, args.relPath, DEFAULT_MAX_HTML_BYTES);
      if (!res.ok) return toolError(res.error);

      let content = res.data.content;
      let inlinedCount = 0;
      if (args.inlineAssets === true) {
        const inlined = inlineLocalAssets(root.realPath, res.data.relPath, content);
        content = inlined.content;
        inlinedCount = inlined.inlinedCount;
      }

      return {
        content: [{ type: 'text', text: `Read ${res.data.relPath} (${res.data.sizeBytes} bytes)` }],
        structuredContent: {
          ...res.data,
          content,
          inlinedCount,
        },
      };
    }

    if (name === 'stat_html_file') {
      const root = activeRoots.find((r) => r.rootId === Number(args.rootId));
      if (!root) return toolError('Workspace root not found');
      const res = statHtmlFile(root.realPath, args.relPath);
      if (!res.ok) return toolError(res.error);
      return {
        content: [{ type: 'text', text: res.data.exists ? 'exists' : 'missing' }],
        structuredContent: res.data,
      };
    }

    return toolError(`Unknown tool: ${name}`);
  }

  async function handleRequest(msg) {
    const { id, method, params } = msg;

    if (method === 'initialize') {
      clientSupportsRoots = Boolean(params?.capabilities?.roots);
      const protocolVersion =
        typeof params?.protocolVersion === 'string' && params.protocolVersion
          ? params.protocolVersion
          : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: 'agy-html-preview',
            version: '1.2.0',
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: UI_RESOURCE_URI,
              name: 'HTML Preview Viewer',
              description:
                'Interactive Preview / Source / Split HTML viewer for Antigravity Web and Desktop.',
              mimeType: UI_MIME_TYPE,
              _meta: {
                ui: {
                  prefersBorder: false,
                },
              },
            },
          ],
        },
      };
    }

    if (method === 'resources/read') {
      if (params?.uri !== UI_RESOURCE_URI) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: `Resource not found: ${params?.uri}` },
        };
      }
      let html;
      try {
        html = readFileSync(appHtmlPath, 'utf8');
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: `Failed to read MCP App HTML: ${err.message}` },
        };
      }
      if (!html || Buffer.byteLength(html, 'utf8') > MAX_RESOURCE_BYTES) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: 'MCP App HTML is empty or exceeds 10 MiB' },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: UI_RESOURCE_URI,
              mimeType: UI_MIME_TYPE,
              text: html,
              _meta: {
                ui: {
                  prefersBorder: false,
                },
              },
            },
          ],
        },
      };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: TOOLS },
      };
    }

    if (method === 'tools/call') {
      const result = await callTool(params?.name, params?.arguments || {});
      return {
        jsonrpc: '2.0',
        id,
        result,
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }

  function handleNotification(method) {
    if (method === 'notifications/initialized' && clientSupportsRoots) {
      void syncClientRootsIfSupported();
    } else if (method === 'notifications/roots/list_changed') {
      void syncClientRootsIfSupported();
    }
  }

  return {
    handleRequest,
    handleNotification,
    setClientRoots(uris) {
      clientRootUris = Array.isArray(uris) ? uris : [];
      mergeAndRefreshRoots();
    },
  };
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  let dataDir = process.env.PLUGIN_DATA || '';
  const workspaces = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--data-dir' && args[i + 1]) {
      dataDir = args[i + 1];
      i += 1;
    } else if (a.startsWith('--data-dir=')) {
      dataDir = a.slice('--data-dir='.length);
    } else if (a === '--workspace' && args[i + 1]) {
      workspaces.push(args[i + 1]);
      i += 1;
    }
  }
  return { dataDir, workspaces };
}

function startStdioServer() {
  const cli = parseCliArgs(process.argv);
  let nextClientReqId = 1;
  const pendingClientRequests = new Map();

  function writeJsonLine(obj) {
    process.stdout.write(JSON.stringify(obj) + '\n');
  }

  function requestClientRoots() {
    return new Promise((resolveReq, rejectReq) => {
      const reqId = `srv_${nextClientReqId++}`;
      const timer = setTimeout(() => {
        pendingClientRequests.delete(reqId);
        rejectReq(new Error('roots/list timeout'));
      }, 3000);
      pendingClientRequests.set(reqId, {
        resolve: (result) => {
          clearTimeout(timer);
          resolveReq(result?.roots || []);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectReq(err);
        },
      });
      writeJsonLine({ jsonrpc: '2.0', id: reqId, method: 'roots/list', params: {} });
    });
  }

  const dispatcher = createMcpDispatcher({
    dataDir: cli.dataDir,
    initialWorkspaces: cli.workspaces,
    requestClientRoots,
  });

  process.stdin.setEncoding('utf8');
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      writeJsonLine({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
      return;
    }

    // Response to a server-initiated request (e.g. roots/list)
    if (msg.id !== undefined && msg.method === undefined) {
      const pending = pendingClientRequests.get(msg.id);
      if (pending) {
        pendingClientRequests.delete(msg.id);
        if (msg.error) pending.reject(new Error(msg.error.message || 'Client RPC error'));
        else pending.resolve(msg.result);
      }
      return;
    }

    // Notification (no id)
    if (msg.id === undefined || msg.id === null) {
      if (typeof msg.method === 'string') {
        dispatcher.handleNotification(msg.method, msg.params);
      }
      return;
    }

    try {
      const response = await dispatcher.handleRequest(msg);
      if (response) writeJsonLine(response);
    } catch (err) {
      writeJsonLine({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32603, message: err?.message || 'Internal error' },
      });
    }
  });
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMainModule) {
  startStdioServer();
}
