import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ToolModule } from '@clankutils/core';
import type { CatalogTool } from './catalog.js';

// Never resolve executable code relative to the caller or a shared data home.
const root = path.join(homedir(), '.local', 'lib', 'clankutils');
const receipt = (tool: CatalogTool) => path.join(root, tool.name + '.json');
const range = '^0.1.0';

function checkStore() {
  const info = fs.lstatSync(root);
  if (!info.isDirectory() || fs.realpathSync(root) !== root ||
      info.uid !== process.getuid?.() || (info.mode & 0o022) !== 0) {
    throw new Error(`Unsafe tool directory: ${root}. Use a private directory owned by your account.`);
  }
}

function checkedFile(file: string) {
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) {
    throw new Error(`Expected a regular file without symlinks: ${file}`);
  }
  return file;
}

function readJson(file: string) {
  return JSON.parse(fs.readFileSync(checkedFile(file), 'utf8'));
}

function inspect(tool: CatalogTool, dir: string) {
  const pkg = path.join(dir, 'node_modules', tool.package);
  const manifest = readJson(path.join(pkg, 'package.json'));
  const version: string = manifest.version;
  if (manifest.name !== tool.package || manifest.type !== 'module' ||
      typeof version !== 'string' || !/^0\.1\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected ${tool.package}@${range}`);
  }
  const target = manifest.exports?.['.'] ?? manifest.exports;
  const entry = path.resolve(pkg, typeof target === 'string' ? target : target?.import ?? manifest.main);
  if (!entry.startsWith(pkg + path.sep)) throw new Error(`Invalid entry point for ${tool.package}`);
  return { dir, version, entry: checkedFile(entry) };
}

export function installed(tool: CatalogTool) {
  if (!fs.existsSync(receipt(tool))) return;
  checkStore();
  try {
    const { folder, version } = readJson(receipt(tool));
    if (typeof folder !== 'string' || !folder.startsWith(tool.name + '-') || !/^[a-z]+-[a-zA-Z0-9]{6}$/.test(folder)) return;
    const current = inspect(tool, path.join(root, folder));
    if (version === current.version) return current;
  } catch {
    // Treat damaged installs as absent. Never load or delete code via an invalid receipt.
    return;
  }
}

export async function load(tool: CatalogTool): Promise<ToolModule | undefined> {
  const current = installed(tool);
  if (!current) return;
  const exports = await import(pathToFileURL(current.entry).href);
  const mod = exports.default ?? exports.tool;
  if (mod?.meta?.name !== tool.name || typeof mod.run !== 'function') {
    throw new Error(`Invalid ToolModule for ${tool.package}`);
  }
  return mod;
}

function download(tool: CatalogTool, dir: string) {
  // A fresh project per tool isolates npm from other installs and the caller's .npmrc.
  fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  const spec = `${tool.package}@${range}`;
  const result = spawnSync('npm', [
    'install', '--prefix', dir, '--global=false', '--workspaces=false',
    '--registry=https://registry.npmjs.org/', '--@clankutils:registry=https://registry.npmjs.org/',
    '--strict-ssl', '--ignore-scripts', '--no-bin-links', '--no-save', '--no-audit', '--no-fund', '--no-update-notifier', spec,
  ], { cwd: dir, shell: false, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
  if (result.error) {
    if ('code' in result.error && result.error.code === 'ENOENT') throw new Error('npm not found. Install npm and check PATH.');
    throw result.error;
  }
  if (result.status !== 0) {
    if (/\b(E404|ETARGET)\b/.test(result.stderr)) {
      throw new Error(`${spec} is unavailable on npm. It may not be published yet. Try again later.`);
    }
    const code = result.stderr.match(/\bcode (E[A-Z0-9_]+)\b/)?.[1] ?? result.signal ?? result.status;
    throw new Error(`npm install failed for ${spec} (${code}). Check npm, network and disk access.`);
  }
  return inspect(tool, dir);
}

export function manage(action: 'install' | 'update' | 'remove', tool: CatalogTool) {
  const { name } = tool;
  const current = installed(tool);
  if (action === 'remove') {
    if (fs.existsSync(receipt(tool))) fs.unlinkSync(receipt(tool));
    if (!current) return { name, status: 'not installed', version: null };
    fs.rmSync(current.dir, { recursive: true, force: true });
    return { name, status: 'removed', version: null };
  }
  if (action === 'update' && !current) throw new Error(`Not installed. Run clank install ${name}`);
  if (action === 'install' && current) return { name, status: 'already installed', version: current.version };

  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  checkStore();
  const dir = fs.mkdtempSync(path.join(root, name + '-'));
  let activated = false;
  try {
    const { version } = download(tool, dir);
    if (version === current?.version) return { name, status: 'up to date', version };

    // Switch only after npm and validation succeed. A failed update keeps the old receipt.
    const temp = path.join(dir, 'receipt.json');
    fs.writeFileSync(temp, JSON.stringify({ folder: path.basename(dir), version }));
    fs.renameSync(temp, receipt(tool));
    activated = true;
    if (current) fs.rmSync(current.dir, { recursive: true, force: true });
    return { name, status: current ? 'updated' : 'installed', version };
  } finally {
    if (!activated) fs.rmSync(dir, { recursive: true, force: true });
  }
}
