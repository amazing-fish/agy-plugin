import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const $ = (id) => document.getElementById(id);
const stageEl = $('stage');
const previewFrame = $('preview-frame');
const fileTriggerLabel = $('file-trigger-label');
const filePicker = $('file-picker');
const fileSearchInput = $('file-search');
const wsInput = $('ws-input');
const fileListEl = $('file-list');
const statusBanner = $('status-banner');
const statusBannerText = $('status-banner-text');
const statusBannerAction = $('status-banner-action');
const sourceMetaEl = $('source-meta');
const sourceScrollEl = $('source-scroll');
const findBarEl = $('find-bar');
const findInputEl = $('find-input');
const findCountEl = $('find-count');
const emptyStateEl = $('empty-state');
const emptyTitleEl = $('empty-title');
const emptyDescEl = $('empty-desc');
const emptyWsInput = $('empty-ws-input');
const btnWatch = $('btn-watch');
const btnInlineAssets = $('btn-inline-assets');
const assetModeLabel = $('asset-mode-label');
const btnSendAgent = $('btn-send-agent');
const agentDialog = $('agent-dialog');
const agentDialogFile = $('agent-dialog-file');
const agentPromptEl = $('agent-prompt');
const splitterEl = $('splitter');
const toastEl = $('toast');

const state = {
  roots: [],
  files: [],
  filteredFiles: [],
  focusedOptionIdx: -1,
  selectedFile: null,
  content: '',
  mtimeMs: 0,
  sizeBytes: 0,
  inlinedCount: 0,
  mode: 'preview',
  watchEnabled: true,
  inlineAssets: false,
  splitRatio: 0.5,
  scrollRatio: 0,
  activeNonce: '',
  watchTimer: null,
  unchangedPolls: 0,
  findQuery: '',
  findMatches: [],
  findIndex: -1,
  toastTimer: null,
  hasLocalAssetHints: false,
};

const app = new App({ name: 'HTML Preview', version: '1.2.0' }, {});

function normalizeMode(raw) {
  const val = String(raw || '').trim().toLowerCase();
  return val === 'preview' || val === 'source' || val === 'split' ? val : '';
}

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('visible');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
}

function setBanner(message, { isError = false, actionText = '', onAction = null } = {}) {
  if (!message) {
    statusBanner.classList.remove('visible', 'is-error');
    statusBannerText.textContent = '';
    statusBannerAction.style.display = 'none';
    statusBannerAction.onclick = null;
    return;
  }
  statusBannerText.textContent = message;
  statusBanner.classList.toggle('is-error', isError);
  statusBanner.classList.add('visible');
  if (actionText && typeof onAction === 'function') {
    statusBannerAction.textContent = actionText;
    statusBannerAction.style.display = 'inline-block';
    statusBannerAction.onclick = onAction;
  } else {
    statusBannerAction.style.display = 'none';
    statusBannerAction.onclick = null;
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimeAgo(mtimeMs) {
  if (!mtimeMs) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - mtimeMs) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(mtimeMs);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function detectRelativeLocalAssets(html) {
  if (!html) return false;
  const attrRe = /<(?:link|script|img|source)\b[^>]*\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = attrRe.exec(html)) !== null) {
    const val = match[1].trim();
    if (val && !/^(?:https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(val)) {
      return true;
    }
  }
  return false;
}

function generateNonce() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildSandboxHtmlWithScrollHook(rawHtml, nonce, initialRatio) {
  const hook = `<script>(function(){
var N=${JSON.stringify(nonce)};
var R=${JSON.stringify(initialRatio)};
var t=0;
function getRatio(){
  var el=document.scrollingElement||document.documentElement||document.body;
  if(!el)return 0;
  var max=el.scrollHeight-el.clientHeight;
  return max>0?Math.max(0,Math.min(1,el.scrollTop/max)):0;
}
function applyRatio(r){
  var el=document.scrollingElement||document.documentElement||document.body;
  if(!el||!(r>0))return;
  var max=el.scrollHeight-el.clientHeight;
  if(max>0)el.scrollTop=Math.round(max*r);
}
window.addEventListener('scroll',function(){
  if(t)return;
  t=requestAnimationFrame(function(){t=0;window.parent.postMessage({type:'agy-preview-scroll',nonce:N,ratio:getRatio()},'*');});
},{passive:true});
window.addEventListener('message',function(e){
  if(e.source===window.parent&&e.data&&e.data.type==='agy-preview-restore-scroll'&&e.data.nonce===N){applyRatio(Number(e.data.ratio)||0);}
});
window.addEventListener('keydown',function(e){
  if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
  var k=String(e.key||'').toLowerCase();
  if(k==='1'||k==='2'||k==='3'||k==='r'||k==='f'){e.preventDefault();window.parent.postMessage({type:'agy-preview-shortcut',nonce:N,key:k},'*');}
});
if(document.readyState==='complete'){applyRatio(R);}else{window.addEventListener('load',function(){applyRatio(R);});}
})();<\/script>`;
  if (/<\/body>/i.test(rawHtml)) {
    return rawHtml.replace(/<\/body>/i, hook + '</body>');
  }
  return rawHtml + hook;
}

function renderPreviewFrame(preserveScroll = false) {
  if (!state.selectedFile) return;
  const targetRatio = preserveScroll ? state.scrollRatio : 0;
  state.activeNonce = generateNonce();
  previewFrame.srcdoc = buildSandboxHtmlWithScrollHook(state.content, state.activeNonce, targetRatio);
}

function syncPreviewScrollRatio() {
  if (previewFrame.contentWindow && state.activeNonce) {
    previewFrame.contentWindow.postMessage(
      { type: 'agy-preview-restore-scroll', nonce: state.activeNonce, ratio: state.scrollRatio },
      '*'
    );
  }
}

function syncSourceScrollRatio() {
  const max = sourceScrollEl.scrollHeight - sourceScrollEl.clientHeight;
  if (max > 0) sourceScrollEl.scrollTop = Math.round(max * state.scrollRatio);
}

sourceScrollEl.addEventListener(
  'scroll',
  () => {
    if (state.mode !== 'source' && state.mode !== 'split') return;
    const max = sourceScrollEl.scrollHeight - sourceScrollEl.clientHeight;
    state.scrollRatio = max > 0 ? Math.max(0, Math.min(1, sourceScrollEl.scrollTop / max)) : 0;
  },
  { passive: true }
);

function appendHighlightedText(parent, text, className, queryLower) {
  if (!text) return;
  if (!queryLower) {
    if (!className) {
      parent.appendChild(document.createTextNode(text));
    } else {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      parent.appendChild(span);
    }
    return;
  }
  const lower = text.toLowerCase();
  let cursor = 0;
  while (cursor < text.length) {
    const hitIdx = lower.indexOf(queryLower, cursor);
    if (hitIdx === -1) {
      appendHighlightedText(parent, text.slice(cursor), className, '');
      break;
    }
    if (hitIdx > cursor) appendHighlightedText(parent, text.slice(cursor, hitIdx), className, '');
    const mark = document.createElement('mark');
    mark.className = 'find-hit';
    mark.textContent = text.slice(hitIdx, hitIdx + queryLower.length);
    parent.appendChild(mark);
    state.findMatches.push(mark);
    cursor = hitIdx + queryLower.length;
  }
}

function renderHtmlLineTokens(lineEl, lineText, queryLower) {
  let i = 0;
  const n = lineText.length;
  while (i < n) {
    if (lineText.startsWith('<!--', i)) {
      const end = lineText.indexOf('-->', i + 4);
      const sliceEnd = end === -1 ? n : end + 3;
      appendHighlightedText(lineEl, lineText.slice(i, sliceEnd), 'tok-comment', queryLower);
      i = sliceEnd;
      continue;
    }
    if (lineText[i] === '<') {
      const closeIdx = lineText.indexOf('>', i + 1);
      if (closeIdx === -1) {
        appendHighlightedText(lineEl, lineText.slice(i), 'tok-tag', queryLower);
        break;
      }
      const tagSegment = lineText.slice(i, closeIdx + 1);
      const tagMatch = tagSegment.match(/^(<\/?!?[A-Za-z0-9:-]+)([\s\S]*?)(\/?>)$/);
      if (!tagMatch) {
        appendHighlightedText(lineEl, tagSegment, 'tok-tag', queryLower);
      } else {
        const [, openTag, attrsPart, closeTag] = tagMatch;
        const bracketLen = openTag.startsWith('</') ? 2 : 1;
        appendHighlightedText(lineEl, openTag.slice(0, bracketLen), 'tok-punct', queryLower);
        appendHighlightedText(lineEl, openTag.slice(bracketLen), 'tok-tag', queryLower);
        if (attrsPart) {
          const attrTokenRe = /(\s+)|([A-Za-z0-9_:-]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)|([^\s]+)/g;
          let m;
          while ((m = attrTokenRe.exec(attrsPart)) !== null) {
            if (m[1]) appendHighlightedText(lineEl, m[1], '', queryLower);
            else if (m[2]) {
              appendHighlightedText(lineEl, m[2], 'tok-attr', queryLower);
              appendHighlightedText(lineEl, m[3], 'tok-punct', queryLower);
              appendHighlightedText(lineEl, m[4], 'tok-val', queryLower);
            } else if (m[5]) appendHighlightedText(lineEl, m[5], 'tok-attr', queryLower);
          }
        }
        appendHighlightedText(lineEl, closeTag, 'tok-punct', queryLower);
      }
      i = closeIdx + 1;
      continue;
    }
    const nextTag = lineText.indexOf('<', i);
    const sliceEnd = nextTag === -1 ? n : nextTag;
    appendHighlightedText(lineEl, lineText.slice(i, sliceEnd), '', queryLower);
    i = sliceEnd;
  }
}

function renderSourceView() {
  const lines = state.content ? state.content.split(/\r?\n/) : [''];
  const inlineTag = state.inlineAssets && state.inlinedCount > 0 ? ` · 已内联 ${state.inlinedCount} 项资源` : '';
  sourceMetaEl.textContent = `${lines.length} 行 · ${formatBytes(state.sizeBytes)} · MCP App${inlineTag}`;
  const queryLower = state.findQuery.trim().toLowerCase();
  state.findMatches = [];

  const frag = document.createDocumentFragment();
  for (let idx = 0; idx < lines.length; idx += 1) {
    const row = document.createElement('div');
    row.className = 'code-line';

    const num = document.createElement('span');
    num.className = 'line-num';
    num.textContent = String(idx + 1);

    const code = document.createElement('span');
    code.className = 'line-text';
    renderHtmlLineTokens(code, lines[idx], queryLower);

    row.appendChild(num);
    row.appendChild(code);
    frag.appendChild(row);
  }
  sourceScrollEl.replaceChildren(frag);

  if (queryLower && state.findMatches.length > 0) {
    if (state.findIndex < 0 || state.findIndex >= state.findMatches.length) state.findIndex = 0;
    highlightCurrentMatch();
  } else {
    state.findIndex = -1;
    updateFindCounter();
  }
}

function updateFindCounter() {
  const total = state.findMatches.length;
  const current = total > 0 && state.findIndex >= 0 ? state.findIndex + 1 : 0;
  findCountEl.textContent = `${current} / ${total}`;
}

function highlightCurrentMatch() {
  for (const el of state.findMatches) {
    el.classList.remove('current');
    el.closest('.code-line')?.classList.remove('is-active-match');
  }
  const active = state.findMatches[state.findIndex];
  if (active) {
    active.classList.add('current');
    active.closest('.code-line')?.classList.add('is-active-match');
    active.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  updateFindCounter();
}

function stepFindMatch(delta) {
  if (state.findMatches.length === 0) return;
  const total = state.findMatches.length;
  state.findIndex = (state.findIndex + delta + total) % total;
  highlightCurrentMatch();
}

function openFindBar() {
  if (state.mode === 'preview') setMode('source');
  findBarEl.classList.add('visible');
  findInputEl.focus();
  findInputEl.select();
}

function closeFindBar() {
  findBarEl.classList.remove('visible');
  if (state.findQuery) {
    state.findQuery = '';
    findInputEl.value = '';
    renderSourceView();
  }
}

function applySplitRatio(ratio) {
  const clamped = Math.max(0.2, Math.min(0.8, ratio));
  state.splitRatio = clamped;
  const previewPane = stageEl.querySelector('.preview-pane');
  const sourcePane = stageEl.querySelector('.source-pane');
  if (state.mode === 'split') {
    previewPane.style.flex = `0 0 ${(clamped * 100).toFixed(2)}%`;
    sourcePane.style.flex = '1 1 0';
  } else {
    previewPane.style.flex = '';
    sourcePane.style.flex = '';
  }
}

function setMode(nextMode) {
  const normalized = normalizeMode(nextMode) || 'preview';
  const prevMode = state.mode;
  state.mode = normalized;
  stageEl.dataset.mode = normalized;
  for (const btn of document.querySelectorAll('.seg-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === normalized));
  }
  applySplitRatio(state.splitRatio);
  if (normalized === 'source' || normalized === 'split') requestAnimationFrame(() => syncSourceScrollRatio());
  if ((normalized === 'preview' || normalized === 'split') && prevMode === 'source') {
    requestAnimationFrame(() => syncPreviewScrollRatio());
  }
}

function updateAssetModeUi() {
  btnInlineAssets.setAttribute('aria-pressed', String(state.inlineAssets));
  assetModeLabel.textContent = state.inlineAssets ? '内联资源' : '沙箱';
  btnInlineAssets.classList.toggle('has-hint', !state.inlineAssets && state.hasLocalAssetHints);
}

function renderFileList() {
  const filter = fileSearchInput.value.trim().toLowerCase();
  state.filteredFiles = state.files.filter((f) => {
    if (!filter) return true;
    return f.relPath.toLowerCase().includes(filter) || f.rootName.toLowerCase().includes(filter);
  });

  const frag = document.createDocumentFragment();
  if (state.filteredFiles.length === 0) {
    const empty = document.createElement('div');
    empty.style.padding = '16px 12px';
    empty.style.fontSize = '12px';
    empty.style.color = 'var(--hp-fg-muted)';
    empty.textContent = state.files.length === 0 ? '工作区暂无 .html / .htm 文件' : '无匹配文件';
    frag.appendChild(empty);
    fileListEl.replaceChildren(frag);
    return;
  }

  state.filteredFiles.forEach((f, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'file-option';
    btn.setAttribute('role', 'option');
    const isSelected =
      state.selectedFile &&
      state.selectedFile.rootId === f.rootId &&
      state.selectedFile.relPath === f.relPath;
    btn.setAttribute('aria-selected', String(Boolean(isSelected)));
    if (isSelected) btn.classList.add('is-selected');
    if (idx === state.focusedOptionIdx) btn.classList.add('is-focused');

    const pathSpan = document.createElement('span');
    pathSpan.className = 'file-option-path';
    pathSpan.textContent = f.relPath;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'file-option-meta';
    const rootTag = state.roots.length > 1 ? `${f.rootName} · ` : '';
    metaSpan.textContent = `${rootTag}${formatBytes(f.sizeBytes)} · ${formatTimeAgo(f.mtimeMs)}`;

    btn.appendChild(pathSpan);
    btn.appendChild(metaSpan);
    btn.addEventListener('click', () => {
      closePopover();
      openFile(f, { preserveScroll: false });
    });
    frag.appendChild(btn);
  });
  fileListEl.replaceChildren(frag);
}

function closePopover() {
  try {
    if (typeof filePicker.hidePopover === 'function') filePicker.hidePopover();
    else filePicker.classList.remove(':popover-open');
  } catch {
    filePicker.classList.remove(':popover-open');
  }
}

async function callServer(name, args) {
  const res = await app.callServerTool({ name, arguments: args });
  if (res?.isError) {
    const msg = res.content?.map((c) => c.text).join('\n') || `${name} failed`;
    throw new Error(msg);
  }
  return res?.structuredContent || {};
}

async function openFile(fileItem, { preserveScroll = false } = {}) {
  if (!fileItem) return;
  try {
    const data = await callServer('read_html_file', {
      rootId: fileItem.rootId,
      relPath: fileItem.relPath,
      inlineAssets: state.inlineAssets,
    });
    state.selectedFile = {
      rootId: fileItem.rootId,
      rootName: fileItem.rootName || '',
      relPath: data.relPath,
      mtimeMs: data.mtimeMs,
      sizeBytes: data.sizeBytes,
    };
    state.content = data.content || '';
    state.mtimeMs = data.mtimeMs || 0;
    state.sizeBytes = data.sizeBytes || 0;
    state.inlinedCount = data.inlinedCount || 0;
    state.unchangedPolls = 0;
    if (!preserveScroll) state.scrollRatio = 0;

    fileTriggerLabel.textContent = data.relPath;
    fileTriggerLabel.title = data.relPath;
    emptyStateEl.classList.remove('visible');
    setBanner('');

    state.hasLocalAssetHints = detectRelativeLocalAssets(state.content);
    updateAssetModeUi();
    renderFileList();
    renderSourceView();
    renderPreviewFrame(preserveScroll);
  } catch (err) {
    setBanner(`读取失败: ${err.message}`, { isError: true });
  }
}

async function applyWorkspaceSnapshot(snap) {
  state.roots = Array.isArray(snap?.roots) ? snap.roots : [];
  state.files = Array.isArray(snap?.files) ? snap.files : [];
  if (snap?.mode) setMode(snap.mode);

  if (state.files.length === 0) {
    state.selectedFile = null;
    fileTriggerLabel.textContent = state.roots.length === 0 ? '设置工作区' : '无 HTML 文件';
    emptyTitleEl.textContent =
      state.roots.length === 0 ? '未检测到工作区目录' : '当前工作区未发现 HTML 文件';
    emptyDescEl.textContent =
      state.roots.length === 0
        ? '在下方输入宿主机项目路径（如 D:\\Develop\\Project\\my-app），或让 Agent 调用 preview_html。'
        : '在工作区创建任意 .html 或 .htm 文件后点击重新扫描即可预览。';
    emptyStateEl.classList.add('visible');
    renderFileList();
    return;
  }

  emptyStateEl.classList.remove('visible');
  const chosen =
    snap?.selected ||
    (state.selectedFile &&
      state.files.find(
        (f) => f.rootId === state.selectedFile.rootId && f.relPath === state.selectedFile.relPath
      )) ||
    state.files[0];

  await openFile(chosen, { preserveScroll: false });
}

async function registerWorkspacePath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) {
    showToast('请输入工作区目录路径');
    return;
  }
  try {
    const existing = state.roots.map((r) => r.uri);
    const snap = await callServer('set_workspaces', {
      workspacePaths: [trimmed, ...existing],
    });
    await applyWorkspaceSnapshot(snap);
    closePopover();
    showToast(`已扫描 ${snap.files?.length || 0} 个 HTML 文件`);
  } catch (err) {
    showToast(`扫描失败: ${err.message}`);
  }
}

async function refreshList() {
  try {
    const snap = await callServer('list_html_files', {});
    await applyWorkspaceSnapshot(snap);
  } catch (err) {
    setBanner(`扫描工作区失败: ${err.message}`, { isError: true });
  }
}

function scheduleWatchPoll() {
  clearTimeout(state.watchTimer);
  if (!state.watchEnabled || document.hidden) return;
  const delayMs = state.unchangedPolls >= 4 ? 6000 : 2000;
  state.watchTimer = setTimeout(runWatchPoll, delayMs);
}

async function runWatchPoll() {
  if (!state.watchEnabled || document.hidden || !state.selectedFile) {
    scheduleWatchPoll();
    return;
  }
  try {
    const st = await callServer('stat_html_file', {
      rootId: state.selectedFile.rootId,
      relPath: state.selectedFile.relPath,
    });
    if (!st.exists) {
      setBanner(`文件已从磁盘移除: ${state.selectedFile.relPath}`, {
        isError: true,
        actionText: '重新扫描',
        onAction: () => refreshList(),
      });
      state.unchangedPolls += 1;
    } else if (st.mtimeMs !== state.mtimeMs || st.sizeBytes !== state.sizeBytes) {
      state.unchangedPolls = 0;
      await new Promise((r) => setTimeout(r, 300));
      await openFile(state.selectedFile, { preserveScroll: true });
    } else {
      state.unchangedPolls += 1;
    }
  } catch {
    state.unchangedPolls += 1;
  }
  scheduleWatchPoll();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.watchEnabled) {
    state.unchangedPolls = 0;
    scheduleWatchPoll();
  } else {
    clearTimeout(state.watchTimer);
  }
});

async function copyTextSafe(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below.
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function openBlobTab(forExport = false) {
  if (!state.selectedFile) return;
  const blob = new Blob([state.content || ''], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const win = window.open(blobUrl, '_blank');
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  if (win) {
    try { win.opener = null; } catch {}
    showToast(forExport ? '已在新标签页打开，可用 Ctrl+S 保存' : '已在新标签页打开');
  } else {
    showToast('浏览器拦截了新标签页，请允许弹窗');
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== previewFrame.contentWindow) return;
  if (event.data?.type === 'agy-preview-scroll' && event.data?.nonce === state.activeNonce) {
    const ratio = Number(event.data.ratio);
    if (Number.isFinite(ratio)) state.scrollRatio = Math.max(0, Math.min(1, ratio));
  } else if (event.data?.type === 'agy-preview-shortcut' && event.data?.nonce === state.activeNonce) {
    handleShortcutKey(event.data.key);
  }
});

function handleShortcutKey(key) {
  if (key === '1') setMode('preview');
  else if (key === '2') setMode('source');
  else if (key === '3') setMode('split');
  else if (key === 'r') {
    if (state.selectedFile) openFile(state.selectedFile, { preserveScroll: true });
    else refreshList();
  } else if (key === 'f') openFindBar();
}

window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === '1' || key === '2' || key === '3' || key === 'r' || key === 'f') {
    e.preventDefault();
    handleShortcutKey(key);
  }
});

for (const btn of document.querySelectorAll('.seg-btn')) {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
}

$('btn-refresh').addEventListener('click', async () => {
  if (state.selectedFile) {
    await openFile(state.selectedFile, { preserveScroll: true });
    showToast('已刷新');
  } else {
    await refreshList();
  }
});

$('empty-refresh').addEventListener('click', () => refreshList());
$('ws-add-btn').addEventListener('click', () => registerWorkspacePath(wsInput.value));
wsInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    registerWorkspacePath(wsInput.value);
  }
});
$('empty-ws-btn').addEventListener('click', () => registerWorkspacePath(emptyWsInput.value));
emptyWsInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    registerWorkspacePath(emptyWsInput.value);
  }
});

btnWatch.addEventListener('click', () => {
  state.watchEnabled = !state.watchEnabled;
  btnWatch.setAttribute('aria-pressed', String(state.watchEnabled));
  if (state.watchEnabled) {
    state.unchangedPolls = 0;
    scheduleWatchPoll();
    showToast('已开启自动监听');
  } else {
    clearTimeout(state.watchTimer);
    showToast('已暂停自动监听');
  }
});

btnInlineAssets.addEventListener('click', async () => {
  state.inlineAssets = !state.inlineAssets;
  updateAssetModeUi();
  if (state.selectedFile) {
    await openFile(state.selectedFile, { preserveScroll: true });
  }
  showToast(
    state.inlineAssets ? '已开启相对资源安全内联' : '已切换至严格单文件沙箱模式'
  );
});

$('btn-open-tab').addEventListener('click', () => openBlobTab(false));

$('btn-export-html').addEventListener('click', () => {
  if (!state.selectedFile) return;
  try {
    const fe = window.frameElement;
    if (fe && fe.hasAttribute('sandbox') && !fe.sandbox?.contains('allow-downloads')) {
      openBlobTab(true);
      return;
    }
  } catch {
    openBlobTab(true);
    return;
  }
  const filename = state.selectedFile.relPath.split('/').pop() || 'preview.html';
  const blob = new Blob([state.content || ''], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  showToast(`已导出 ${filename}`);
});

$('btn-copy-source').addEventListener('click', async () => {
  if (!state.content) return;
  const ok = await copyTextSafe(state.content);
  showToast(ok ? '已复制源码' : '复制失败，请手动全选复制');
});

$('btn-find').addEventListener('click', openFindBar);
$('find-close').addEventListener('click', closeFindBar);
$('find-prev').addEventListener('click', () => stepFindMatch(-1));
$('find-next').addEventListener('click', () => stepFindMatch(1));
findInputEl.addEventListener('input', () => {
  state.findQuery = findInputEl.value;
  state.findIndex = 0;
  renderSourceView();
});
findInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    stepFindMatch(e.shiftKey ? -1 : 1);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFindBar();
  }
});

if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
  $('file-trigger').addEventListener('click', () => {
    filePicker.classList.toggle(':popover-open');
    if (filePicker.classList.contains(':popover-open')) fileSearchInput.focus();
  });
}
filePicker.addEventListener('toggle', (e) => {
  if (e.newState === 'open') {
    state.focusedOptionIdx = -1;
    renderFileList();
    requestAnimationFrame(() => fileSearchInput.focus());
  }
});
fileSearchInput.addEventListener('input', () => {
  state.focusedOptionIdx = 0;
  renderFileList();
});
fileSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && state.filteredFiles.length > 0) {
    e.preventDefault();
    state.focusedOptionIdx = (state.focusedOptionIdx + 1) % state.filteredFiles.length;
    renderFileList();
  } else if (e.key === 'ArrowUp' && state.filteredFiles.length > 0) {
    e.preventDefault();
    state.focusedOptionIdx =
      (state.focusedOptionIdx - 1 + state.filteredFiles.length) % state.filteredFiles.length;
    renderFileList();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const chosen = state.filteredFiles[state.focusedOptionIdx] || state.filteredFiles[0];
    if (chosen) {
      closePopover();
      openFile(chosen, { preserveScroll: false });
    }
  }
});

btnSendAgent.addEventListener('click', () => {
  if (!state.selectedFile) {
    showToast('请先选择一个 HTML 文件');
    return;
  }
  agentDialogFile.textContent = state.selectedFile.relPath;
  agentPromptEl.value = '';
  agentDialog.showModal();
});

agentDialog.addEventListener('close', async () => {
  const action = agentDialog.returnValue;
  agentDialog.returnValue = '';
  if (action !== 'send' || !state.selectedFile) return;
  const instruction = agentPromptEl.value.trim();
  if (!instruction) {
    showToast('请输入修改需求');
    return;
  }
  try {
    await app.sendMessage({
      role: 'user',
      content: [
        {
          type: 'text',
          text: `请修改工作区 HTML 文件 \`${state.selectedFile.relPath}\`：\n${instruction}`,
        },
      ],
    });
    showToast('已发送到当前 Agent 对话');
  } catch (err) {
    showToast(`发送失败: ${err.message}`);
  }
});

new ResizeObserver((entries) => {
  for (const entry of entries) {
    stageEl.dataset.orientation = entry.contentRect.width < 720 ? 'vertical' : 'horizontal';
  }
}).observe(stageEl);

let draggingSplit = false;
splitterEl.addEventListener('pointerdown', (e) => {
  draggingSplit = true;
  splitterEl.classList.add('is-dragging');
  splitterEl.setPointerCapture(e.pointerId);
});
splitterEl.addEventListener('pointermove', (e) => {
  if (!draggingSplit) return;
  const rect = stageEl.getBoundingClientRect();
  const isVertical = stageEl.dataset.orientation === 'vertical';
  const ratio = isVertical
    ? (e.clientY - rect.top) / rect.height
    : (e.clientX - rect.left) / rect.width;
  applySplitRatio(ratio);
});
const stopSplitDrag = () => {
  if (!draggingSplit) return;
  draggingSplit = false;
  splitterEl.classList.remove('is-dragging');
};
splitterEl.addEventListener('pointerup', stopSplitDrag);
splitterEl.addEventListener('pointercancel', stopSplitDrag);
splitterEl.addEventListener('keydown', (e) => {
  let delta = 0;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') delta = -0.05;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') delta = 0.05;
  if (!delta) return;
  e.preventDefault();
  applySplitRatio(state.splitRatio + delta);
});

// Register MCP App handlers BEFORE connect()
app.ontoolinput = () => {
  fileTriggerLabel.textContent = '正在读取 HTML…';
};

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    void applyWorkspaceSnapshot(result.structuredContent);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function bootstrap() {
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

    const caps = app.getHostCapabilities();
    if (!caps?.message) {
      btnSendAgent.style.display = 'none';
    }

    // If opened via global/aux_pane without an immediate ontoolresult, proactively list workspace files.
    if (!state.selectedFile && state.files.length === 0) {
      await refreshList();
    }
    scheduleWatchPoll();
  } catch (err) {
    setBanner(`MCP App 初始化失败: ${err.message}`, { isError: true });
  }
}

bootstrap();
