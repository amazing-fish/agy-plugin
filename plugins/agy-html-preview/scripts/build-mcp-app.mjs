#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PLUGIN_ROOT = resolve(__dirname, '..');
const TEMPLATE_PATH = join(PLUGIN_ROOT, 'mcp', 'app-src', 'template.html');
const ENTRY_PATH = join(PLUGIN_ROOT, 'mcp', 'app-src', 'main.js');
const OUTPUT_PATH = join(PLUGIN_ROOT, 'mcp', 'app.html');

export function buildMcpApp() {
  const tmpBuildDir = mkdtempSync(join(tmpdir(), 'agy-hp-mcp-build-'));
  try {
    writeFileSync(
      join(tmpBuildDir, 'package.json'),
      JSON.stringify({ name: 'agy-hp-mcp-build', private: true, type: 'module' }, null, 2),
      'utf8'
    );

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(
      npmCmd,
      ['install', '--no-save', '--no-audit', '--no-fund', '@modelcontextprotocol/ext-apps@2.0.4', 'esbuild@0.28.2'],
      {
        cwd: tmpBuildDir,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      }
    );

    const esbuildBin = join(
      tmpBuildDir,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild'
    );
    const outJs = join(tmpBuildDir, 'bundle.js');
    execFileSync(
      esbuildBin,
      [
        ENTRY_PATH,
        '--bundle',
        '--format=esm',
        '--platform=browser',
        '--target=es2022',
        '--minify',
        `--outfile=${outJs}`,
      ],
      {
        cwd: PLUGIN_ROOT,
        env: {
          ...process.env,
          NODE_PATH: join(tmpBuildDir, 'node_modules'),
        },
        stdio: 'inherit',
        shell: process.platform === 'win32',
      }
    );

    const template = readFileSync(TEMPLATE_PATH, 'utf8');
    const bundledJs = readFileSync(outJs, 'utf8').replace(/<\/script/gi, '<\\/script');
    if (!template.includes('/* __MCP_APP_BUNDLE__ */')) {
      throw new Error('template.html missing /* __MCP_APP_BUNDLE__ */ placeholder');
    }

    const finalHtml = template
      .replace('/* __MCP_APP_BUNDLE__ */', () => bundledJs)
      .replace(/\r\n/g, '\n');

    mkdirSync(join(PLUGIN_ROOT, 'mcp'), { recursive: true });
    writeFileSync(OUTPUT_PATH, finalHtml, 'utf8');
    const bytes = Buffer.byteLength(finalHtml, 'utf8');
    console.log(`[build-mcp-app] Built ${OUTPUT_PATH} (${bytes} bytes)`);
    return { outputPath: OUTPUT_PATH, bytes };
  } finally {
    if (existsSync(tmpBuildDir)) {
      rmSync(tmpBuildDir, { recursive: true, force: true });
    }
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  buildMcpApp();
}
