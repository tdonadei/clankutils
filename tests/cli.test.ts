import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';

const cli = join(import.meta.dirname, '../dist/clank.js');
const npm = fs.readFileSync(join(import.meta.dirname, 'fixtures/npm.cjs'));
let home: string;
let data: string;

beforeEach(() => {
  home = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'clank test-'));
  data = join(home, 'records');
  fs.symlinkSync(process.execPath, join(home, 'node'));
  fs.writeFileSync(join(home, 'npm'), npm, { mode: 0o700 });
  fs.writeFileSync(join(home, 'version'), '0.1.0');
  return () => fs.rmSync(home, { recursive: true, force: true });
});

function run(args: string[], status = 0) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: home, encoding: 'utf8',
    env: { HOME: home, CLANKUTILS_HOME: data, PATH: home },
  });
  expect(result.status, result.stderr || result.stdout).toBe(status);
  return result;
}

function json(args: string[], status = 0) {
  const { stdout } = run(args.includes('--json') ? args : [...args, '--json'], status);
  const result = JSON.parse(stdout);
  expect(result.ok).toBe(status === 0 || status === 3);
  return result;
}

function calls() {
  return fs.readFileSync(join(home, 'calls'), 'utf8').trim().split('\n');
}

it('installs once per tool, updates selected or installed tools, and removes only the code', () => {
  json(['install', 'board', 'books']);
  run(['install', 'board', 'books']);
  expect(calls()).toHaveLength(2);
  expect(json(['catalog']).data.tools).toContainEqual(
    expect.objectContaining({ name: 'board', installed: true, version: '0.1.0' }),
  );
  fs.writeFileSync(join(home, 'version'), '0.1.1');
  json(['update', 'board']);
  expect(json(['list']).data.tools).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'board', version: '0.1.1' }),
    expect.objectContaining({ name: 'books', version: '0.1.0' }),
  ]));
  json(['update']);
  expect(calls()).toHaveLength(5);
  expect(json(['list']).data.tools).toContainEqual(expect.objectContaining({ name: 'books', version: '0.1.1' }));

  fs.mkdirSync(join(data, 'board'), { recursive: true });
  const db = join(data, 'board/board.db');
  fs.writeFileSync(db, 'keep me');
  json(['remove', 'board']);
  run(['remove', 'board']);
  expect(fs.readFileSync(db, 'utf8')).toBe('keep me');
  expect(json(['list']).data.tools).toMatchObject([{ name: 'books' }]);
  expect(run(['board', '--help'], 2).stderr).toContain('clank install board');
});

it('preserves tool arguments, home, JSON envelope and exit status', () => {
  run(['install', 'board']);
  expect(run(['board', '--help']).stdout).toBe('tool output');
  expect(json(['--json', 'board', '--help'])).toMatchObject({
    tool: 'board', data: { args: ['--json', '--help'], home: data }, meta: { duration_ms: expect.any(Number) },
  });
  expect(json(['board', 'check', '--json', '--', '-literal'], 3).data.args)
    .toEqual(['check', '--json', '--', '-literal']);
});

it('reports missing helpers only for installed tools with an installation hint', () => {
  run(['install', 'books']);
  const { binaries } = json(['doctor']).data;
  expect(Object.keys(binaries)).toEqual(['pdftotext']);
  expect(binaries.pdftotext).toMatchObject({ ok: false, detail: expect.stringContaining('poppler-utils') });
});

it('keeps successful installs across npm E404 and ETARGET, including explicit --all', () => {
  expect(json(['install', 'preflight', 'board'], 1).error.message).toMatch(/preflight.*unavailable/i);
  expect(json(['list']).data.tools).toMatchObject([{ name: 'board' }]);
  expect(json(['install', '--all'], 1).error.message).toMatch(/watch.*unavailable/i);
  expect(json(['list']).data.tools).toHaveLength(8);
  expect(calls()).toHaveLength(11);
});

it('refuses an incompatible update and leaves the previous version usable', () => {
  run(['install', 'board']);
  fs.writeFileSync(join(home, 'version'), '0.2.0');
  json(['update', 'board'], 1);
  expect(json(['list']).data.tools).toMatchObject([{ name: 'board', version: '0.1.0' }]);
  expect(run(['board', '--help']).stdout).toBe('tool output');
});

it('rejects the entire batch before invoking npm for non-catalog names or specs', () => {
  for (const name of ['other', '../board', '@clankutils/board', 'board@latest', '--global', 'board;echo', '__proto__']) {
    json(['install', 'board', name], 2);
  }
  expect(fs.existsSync(join(home, 'calls'))).toBe(false);
});

it('ignores packages in the current directory and never installs on dispatch', () => {
  const dir = join(home, 'node_modules/@clankutils/board');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@clankutils/board', version: '0.1.0' }));
  fs.writeFileSync(join(dir, 'index.js'), 'process.exit(99)');
  expect(json(['board', 'status'], 2).error).toMatchObject({
    code: 'not_installed', hint: expect.stringContaining('clank install board'),
  });
  expect(fs.existsSync(join(home, 'calls'))).toBe(false);
});

it('points a fresh agent to the packaged guide and works without any installs', () => {
  const help = run([]).stdout;
  expect(help).toContain('clank guide');
  expect(help).toContain('approval');
  expect(run(['--help']).stdout).toBe(help);
  expect(run(['--version']).stdout.trim()).toBe('0.1.0');
  const guide = fs.readFileSync(join(import.meta.dirname, '../SKILL.md'), 'utf8');
  expect(run(['guide']).stdout).toBe(guide);
  expect(json(['guide']).data.guide).toBe(guide);
  expect(json(['list']).data.tools).toEqual([]);
  expect(json(['doctor']).data).toMatchObject({ ok: true, tools: [], binaries: {}, home: { path: data } });
  expect(json(['update']).data.results).toEqual([]);
  expect(fs.existsSync(join(home, 'calls'))).toBe(false);
});

it('shows the same complete offline catalog in text and JSON', () => {
  const text = run(['catalog']).stdout;
  const { tool, data: { tools }, meta } = json(['catalog']);
  expect(tool).toBe('catalog');
  expect(meta.duration_ms).toEqual(expect.any(Number));
  expect(tools.map((t: { name: string }) => t.name)).toEqual(
    'preflight watch index rolodex board media books sessions eval meter'.split(' '),
  );
  for (const item of tools) {
    expect(item).toMatchObject({ package: '@clankutils/' + item.name, installed: false, version: null });
    expect(item.examples.length).toBeGreaterThanOrEqual(2);
    for (const field of ['summary', 'useWhen', 'skipWhen', 'data', 'privacy', 'package']) {
      expect(item[field]).toBeTruthy();
      expect(text).toContain(item[field]);
    }
    for (const command of item.examples) {
      expect(command.startsWith('clank ' + item.name + ' ')).toBe(true);
      expect(text).toContain(command);
    }
    for (const helper of item.helpers) expect(text).toContain(helper);
  }
  expect(fs.existsSync(join(home, 'calls'))).toBe(false);
});

it('rejects misplaced --all, missing arguments, unknown commands and implicit installs on update', () => {
  for (const args of [['install'], ['remove'], ['install', '--all', 'board'], ['remove', '--all'], ['unknown']]) {
    expect(json(args, 2).error.code).toBe('usage');
  }
  expect(json(['update', 'board'], 1).error.message).toContain('clank install board');
  expect(fs.existsSync(join(home, 'calls'))).toBe(false);
});

it('ignores damaged installs and refuses to import an entry outside its package', () => {
  run(['install', 'board', 'index']);
  const prefix = JSON.parse(calls()[0]!) as string[];
  const entry = join(prefix[prefix.indexOf('--prefix') + 1]!, 'node_modules/@clankutils/board/dist/index.js');
  const external = join(home, 'external.js');
  fs.writeFileSync(external, 'process.exit(99)');
  fs.unlinkSync(entry);
  fs.symlinkSync(external, entry);
  expect(json(['board', '--help'], 2).error.code).toBe('not_installed');
  expect(json(['list']).data.tools).toMatchObject([{ name: 'index' }]);
  expect(json(['catalog']).data.tools).toHaveLength(10);
  run(['remove', 'board']);
  expect(fs.existsSync(external)).toBe(true);
  run(['install', 'board']);
  expect(run(['board', '--help']).stdout).toBe('tool output');
});

it('does not run media probes for a text index', () => {
  const marker = join(home, 'probe');
  for (const name of ['ffmpeg', 'weasyprint', 'pdftotext']) {
    fs.writeFileSync(join(home, name), '#!/bin/sh\necho called > "$HOME/probe"\n', { mode: 0o700 });
  }
  run(['install', 'index']);
  const { binaries } = json(['doctor']).data;
  expect(binaries.pdftotext).toMatchObject({ ok: true, tools: ['index'], path: join(home, 'pdftotext') });
  expect(fs.existsSync(marker)).toBe(false);
  run(['install', 'media']);
  expect(json(['doctor']).data.binaries.ffmpeg.capability.ok).toBe(false);
  expect(fs.existsSync(marker)).toBe(true);
});

it('never resolves an unregistered package even inside the tool store', () => {
  const dir = join(home, '.local/lib/clankutils/board-abc123/node_modules/@clankutils/board');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: '@clankutils/board', version: '0.1.0', type: 'module', main: './index.js',
  }));
  fs.writeFileSync(join(dir, 'index.js'), 'process.exit(99)');
  expect(json(['board', 'status'], 2).error.code).toBe('not_installed');
  expect(json(['list']).data.tools).toEqual([]);
});

it('returns the required doctor checks even if the data home is unwritable', () => {
  fs.writeFileSync(data, 'a file instead of a directory');
  const { stdout } = run(['doctor', '--json'], 3);
  expect(JSON.parse(stdout)).toMatchObject({
    ok: false, error: { code: 'check_failed' }, data: { home: { ok: false, path: data } },
  });
});

it('explains how to recover when npm is missing', () => {
  fs.unlinkSync(join(home, 'npm'));
  expect(json(['install', 'board'], 1).error.message).toContain('Install npm and check PATH');
  expect(json(['list']).data.tools).toEqual([]);
});
