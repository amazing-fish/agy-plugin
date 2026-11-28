#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_NAME = 'agy-html-preview';
const ALLOWED_PLUGIN_KEYS = new Set([
  'name',
  'displayName',
  'description',
  'version',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled',
]);
const TEXT_EXTENSIONS = new Set([
  '.json',
  '.md',
  '.mjs',
  '.js',
  '.html',
  '.htm',
  '.css',
  '.svg',
  '.ps1',
  '.txt',
]);
const RUNTIME_ENTRIES = [
  'plugin.json',
  'mcp_config.json',
  'README.md',
  'assets',
  'mcp',
  'sidecars',
  'rules',
  'skills',
  'scripts',
];

const __dirname = resolve(fileURLToPath(new URL('.', import.meta.url)));
const SOURCE_ROOT = resolve(__dirname, '..');

function defaultTargetDir() {
  return join(homedir(), '.gemini', 'config', 'plugins', PLUGIN_NAME);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let command = 'install';
  let targetDir = defaultTargetDir();

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--target' && args[i + 1]) {
      targetDir = resolve(args[i + 1]);
      i += 1;
    } else if (arg.startsWith('--target=')) {
      targetDir = resolve(arg.slice('--target='.length));
    } else if (!arg.startsWith('-') && ['install', 'uninstall', 'validate', 'status'].includes(arg)) {
      command = arg;
    } else if (arg === '-h' || arg === '--help') {
      command = 'help';
    }
  }
  return { command, targetDir };
}

function hasUtf8Bom(buffer) {
  return buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
}

function normalizeTextToLfNoBom(filePath) {
  const buf = readFileSync(filePath);
  const withoutBom = hasUtf8Bom(buf) ? buf.subarray(3) : buf;
  const normalized = withoutBom.toString('utf8').replace(/\r\n/g, '\n');
  writeFileSync(filePath, normalized, { encoding: 'utf8' });
}

function walkFiles(dirPath, out = []) {
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
  return out;
}

export function installPlugin(targetDir = defaultTargetDir(), sourceRoot = SOURCE_ROOT) {
  if (resolve(targetDir) === resolve(sourceRoot)) {
    throw new Error('Target directory cannot be identical to source repository.');
  }
  if (existsSync(targetDir)) {
    try {
      rmSync(targetDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 });
    } catch (err) {
      // On Windows, a running sidecar or explorer cwd can lock the directory handle (EPERM/EBUSY).
      // Fall back to overwriting runtime entries in-place so upgrades remain idempotent.
      if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') {
        throw err;
      }
    }
  }
  mkdirSync(targetDir, { recursive: true });

  for (const entry of RUNTIME_ENTRIES) {
    const src = join(sourceRoot, entry);
    if (!existsSync(src)) continue;
    const dst = join(targetDir, entry);
    cpSync(src, dst, {
      recursive: true,
      force: true,
      filter: (itemPath) => !itemPath.endsWith(`${join('mcp', 'app-src')}`) && !itemPath.includes(`${join('mcp', 'app-src')}`),
    });
    if (statSync(dst).isDirectory()) {
      for (const file of walkFiles(dst)) {
        if (TEXT_EXTENSIONS.has(extname(file).toLowerCase())) {
          normalizeTextToLfNoBom(file);
        }
      }
    } else if (TEXT_EXTENSIONS.has(extname(dst).toLowerCase())) {
      normalizeTextToLfNoBom(dst);
    }
  }
  return { ok: true, targetDir };
}

export function uninstallPlugin(targetDir = defaultTargetDir()) {
  const existed = existsSync(targetDir);
  if (existed) {
    rmSync(targetDir, { recursive: true, force: true });
  }
  return { ok: true, existed, targetDir };
}

export function validatePlugin(targetDir = defaultTargetDir()) {
  const errors = [];
  const checks = [];

  if (!existsSync(targetDir)) {
    return { ok: false, errors: [`Plugin directory does not exist: ${targetDir}`], checks };
  }

  const pluginJsonPath = join(targetDir, 'plugin.json');
  const mcpConfigPath = join(targetDir, 'mcp_config.json');
  const mcpServerPath = join(targetDir, 'mcp', 'server.mjs');
  const mcpAppPath = join(targetDir, 'mcp', 'app.html');
  const sidecarJsonPath = join(targetDir, 'sidecars', 'viewer', 'sidecar.json');
  const serverPath = join(targetDir, 'sidecars', 'viewer', 'server.mjs');
  const indexPath = join(targetDir, 'sidecars', 'viewer', 'index.html');
  const logoPath = join(targetDir, 'assets', 'logo.svg');
  const rulesPath = join(targetDir, 'rules', 'AGENTS.md');
  const skillPath = join(targetDir, 'skills', 'html-preview', 'SKILL.md');

  for (const required of [
    pluginJsonPath,
    mcpConfigPath,
    mcpServerPath,
    mcpAppPath,
    sidecarJsonPath,
    serverPath,
    indexPath,
    logoPath,
    rulesPath,
    skillPath,
  ]) {
    if (!existsSync(required)) {
      errors.push(`Missing required file: ${required}`);
    }
  }

  for (const jsonPath of [pluginJsonPath, sidecarJsonPath, mcpConfigPath]) {
    if (!existsSync(jsonPath)) continue;
    const raw = readFileSync(jsonPath);
    if (hasUtf8Bom(raw)) {
      errors.push(`UTF-8 BOM detected in ${jsonPath}`);
    }
    try {
      const parsed = JSON.parse(raw.toString('utf8'));
      if (jsonPath === pluginJsonPath) {
        if (parsed.name !== PLUGIN_NAME) {
          errors.push(`plugin.json "name" must be "${PLUGIN_NAME}", got "${parsed.name}"`);
        }
        for (const key of Object.keys(parsed)) {
          if (!ALLOWED_PLUGIN_KEYS.has(key)) {
            errors.push(`Unknown top-level key in plugin.json: "${key}"`);
          }
        }
        checks.push('plugin.json valid and strict');
      } else if (jsonPath === mcpConfigPath) {
        if (!parsed.mcpServers || typeof parsed.mcpServers !== 'object') {
          errors.push('mcp_config.json must declare mcpServers');
        }
        checks.push('mcp_config.json valid');
      } else {
        if (parsed.has_web_ui !== true) {
          errors.push('sidecar.json must set has_web_ui: true');
        }
        const views = parsed.ui_config?.views;
        if (!Array.isArray(views) || views.length === 0) {
          errors.push('sidecar.json must declare ui_config.views');
        } else if (views[0].entrypoint !== 'SIDECAR_UI_ENTRYPOINT_AUX_PANE') {
          errors.push(`Unexpected entrypoint: ${views[0].entrypoint}`);
        }
        checks.push('sidecar.json valid and strict');
      }
    } catch (err) {
      errors.push(`Invalid JSON in ${jsonPath}: ${err.message}`);
    }
  }

  if (existsSync(mcpAppPath)) {
    const appBuf = readFileSync(mcpAppPath);
    if (hasUtf8Bom(appBuf)) {
      errors.push(`UTF-8 BOM detected in ${mcpAppPath}`);
    }
    if (appBuf.length === 0 || appBuf.length >= 10 * 1024 * 1024) {
      errors.push(`mcp/app.html must be non-empty and under 10 MiB (got ${appBuf.length} bytes)`);
    }
    checks.push('mcp/app.html valid (< 10 MiB)');
  }

  if (existsSync(rulesPath)) {
    const rulesText = readFileSync(rulesPath, 'utf8');
    if (rulesText.startsWith('---')) {
      errors.push('rules/AGENTS.md must not include YAML frontmatter');
    }
    checks.push('rules/AGENTS.md valid');
  }

  const agyExecutable = (() => {
    if (process.platform === 'win32') {
      const where = spawnSync('where.exe', ['agy'], { encoding: 'utf8' });
      if (where.status === 0 && where.stdout) {
        return where.stdout.trim().split(/\r?\n/)[0].trim();
      }
      return null;
    }
    const which = spawnSync('which', ['agy'], { encoding: 'utf8' });
    return which.status === 0 && which.stdout ? which.stdout.trim().split(/\r?\n/)[0].trim() : null;
  })();

  if (agyExecutable) {
    const agyCheck = spawnSync(agyExecutable, ['plugin', 'validate', '--strict', targetDir], {
      encoding: 'utf8',
    });
    if (agyCheck.error) {
      errors.push(`Failed to execute agy CLI: ${agyCheck.error.message}`);
    } else if (agyCheck.status !== 0) {
      errors.push(`agy plugin validate --strict failed: ${agyCheck.stderr || agyCheck.stdout}`);
    } else {
      checks.push('agy plugin validate --strict passed');
    }
  } else {
    checks.push('agy CLI not found on PATH (skipped external CLI validation)');
  }

  return { ok: errors.length === 0, errors, checks };
}

function printHelp() {
  console.log(`Usage: node scripts/install.mjs <install|uninstall|validate|status> [--target <dir>]`);
}

function main() {
  const { command, targetDir } = parseArgs(process.argv);
  if (command === 'help') {
    printHelp();
    return;
  }
  if (command === 'install') {
    const res = installPlugin(targetDir);
    const val = validatePlugin(targetDir);
    console.log(`Installed ${PLUGIN_NAME} -> ${res.targetDir}`);
    for (const c of val.checks) console.log(`  [ok] ${c}`);
    if (!val.ok) {
      for (const e of val.errors) console.error(`  [err] ${e}`);
      process.exitCode = 1;
    }
    return;
  }
  if (command === 'uninstall') {
    const res = uninstallPlugin(targetDir);
    console.log(res.existed ? `Uninstalled ${res.targetDir}` : `Not installed: ${res.targetDir}`);
    return;
  }
  if (command === 'validate') {
    const val = validatePlugin(targetDir);
    for (const c of val.checks) console.log(`  [ok] ${c}`);
    if (!val.ok) {
      for (const e of val.errors) console.error(`  [err] ${e}`);
      process.exitCode = 1;
    } else {
      console.log(`Validation succeeded: ${targetDir}`);
    }
    return;
  }
  if (command === 'status') {
    const installed = existsSync(targetDir);
    console.log(`Target: ${targetDir}`);
    console.log(`Installed: ${installed}`);
    if (installed) {
      const val = validatePlugin(targetDir);
      console.log(`Valid: ${val.ok}`);
      for (const e of val.errors) console.error(`  [err] ${e}`);
    }
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
