import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as wait } from 'node:timers/promises';
import { buildSync } from 'esbuild';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-eval-'));
const cli = path.join(root, 'clank.mjs');
let home: string;

beforeAll(() => {
  buildSync({
    entryPoints: ['bin/clank.ts'],
    outfile: cli,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
  });
});
beforeEach(() => {
  home = fs.mkdtempSync(path.join(root, 'home-'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function invoke(status: number, ...args: string[]) {
  const child = spawnSync(process.execPath, [cli, 'eval', ...args], {
    cwd: home,
    env: { ...process.env, CLANKUTILS_HOME: home },
    encoding: 'utf8',
  });
  expect(child.status, child.stderr || child.stdout).toBe(status);
  return child.stdout;
}

function json(status: number, ...args: string[]) {
  const envelope = JSON.parse(invoke(status, '--json', ...args));
  if (status === 0 || status === 3) {
    expect(envelope).toMatchObject({ ok: true, tool: 'eval', meta: { duration_ms: expect.any(Number) } });
    return envelope.data;
  }
  expect(envelope).toMatchObject({
    ok: false,
    error: { code: status === 2 ? 'usage' : 'runtime', message: expect.any(String), hint: expect.any(String) },
  });
  return envelope.error;
}

function fixture(name: string) {
  return path.join(home, 'eval', 'fixtures', name + '.json');
}

it('documents each command and JSON results without creating state', () => {
  const { usage } = json(0, '--help');
  for (const word of ['record', 'list', 'run <name>', 'run --all', 'duration_ms']) {
    expect(usage).toContain(word);
  }
  expect(json(0, 'list')).toEqual({ cases: [] });
  expect(fs.existsSync(path.join(home, 'eval'))).toBe(false);
});

it('records literal argv and both streams, then matches a nonzero exit regardless of timing', () => {
  const command = [
    process.execPath, '-e',
    'console.log(JSON.stringify(process.argv.slice(1))); console.error("err"); process.exitCode = 7',
    '--', '--help', '--json', 'two words', '$(echo expanded)', '--',
  ];
  const data = json(0, 'record', 'sample', '--', ...command);
  expect(data).toEqual({ name: 'sample', ok: true, duration_ms: expect.any(Number) });
  const saved = JSON.parse(fs.readFileSync(fixture('sample'), 'utf8'));
  expect(saved).toMatchObject({
    command,
    stdout: JSON.stringify(command.slice(4)) + '\n',
    stderr: 'err\n',
    exit_code: 7,
    duration_ms: data.duration_ms,
  });
  fs.writeFileSync(fixture('sample'), JSON.stringify({ ...saved, duration_ms: 999999 }));
  expect(json(0, 'run', 'sample')).toEqual({ name: 'sample', ok: true, duration_ms: expect.any(Number) });
});

it('keeps child flags out of eval options and replaces a baseline only after a successful capture', () => {
  const text = invoke(0, 'record', 'flags', '--', process.execPath, '-e', 'console.log(1)', '--', '--json');
  expect(text).toContain('recorded flags');
  json(0, 'record', 'flags', '--', process.execPath, '-e', 'console.log(2)');
  const error = json(1, 'record', 'flags', '--', './no-such-executable');
  expect(error.hint).toContain('PATH');
  expect(JSON.parse(fs.readFileSync(fixture('flags'), 'utf8')).stdout).toBe('2\n');
  expect(invoke(0, 'run', 'flags')).toMatch(/pass flags \d+ ms/);
});

it.each(['stdout', 'stderr', 'exit_code'])('reports an isolated %s mismatch', (field) => {
  const script = path.join(home, 'script.cjs');
  fs.writeFileSync(script, '');
  json(0, 'record', 'changes', '--', process.execPath, script);
  fs.writeFileSync(script, field === 'exit_code' ? 'process.exitCode = 2' : `process.${field}.write("changed")`);
  expect(json(3, 'run', 'changes')).toEqual({ name: 'changes', ok: false, duration_ms: expect.any(Number) });
});

it('distinguishes binary output that decodes to the same UTF-8 replacement character', () => {
  fs.writeFileSync(path.join(home, 'bytes'), Buffer.from([0xff]));
  json(0, 'record', 'binary', '--', process.execPath, '-e', 'process.stdout.write(require("fs").readFileSync("bytes"))');
  fs.writeFileSync(path.join(home, 'bytes'), Buffer.from([0xfe]));
  expect(json(3, 'run', 'binary').ok).toBe(false);
});

it('runs every case in order and stores a timing per case in each replay', () => {
  const script = path.join(home, 'script.cjs');
  fs.writeFileSync(script, 'console.log(1)');
  json(0, 'record', 'z-pass', '--', process.execPath, '-e', 'console.log(1)');
  json(0, 'record', 'a-fail', '--', process.execPath, script);
  fs.writeFileSync(script, 'console.log(2)');
  expect(json(0, 'list')).toEqual({ cases: ['a-fail', 'z-pass'] });
  const { cases } = json(3, 'run', '--all');
  expect(cases).toEqual([
    { name: 'a-fail', ok: false, duration_ms: expect.any(Number) },
    { name: 'z-pass', ok: true, duration_ms: expect.any(Number) },
  ]);
  expect(invoke(3, 'run', '--all')).toMatch(/fail a-fail \d+ ms\npass z-pass \d+ ms/);
  const db = new DatabaseSync(path.join(home, 'eval', 'eval.db'), { readOnly: true });
  try {
    const rows = db.prepare(`
      SELECT runs.id, name, ok, duration_ms FROM runs
      JOIN cases ON cases.run_id = runs.id JOIN timings ON timings.case_id = cases.id
      ORDER BY runs.id, name
    `).all();
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ id: 1, name: 'a-fail', ok: 0, duration_ms: cases[0].duration_ms });
    expect(rows[1]).toMatchObject({ id: 1, name: 'z-pass', ok: 1, duration_ms: cases[1].duration_ms });
    expect(rows[2]?.id).toBe(2);
  } finally {
    db.close();
  }
});

it('waits for a concurrent database initializer without rerunning the child', async () => {
  const log = path.join(home, 'calls');
  json(0, 'record', 'once', '--', process.execPath, '-e', 'require("fs").appendFileSync("calls", "x")');
  const db = new DatabaseSync(path.join(home, 'eval', 'eval.db'));
  db.exec('BEGIN EXCLUSIVE');
  const child = spawn(process.execPath, [cli, 'eval', 'run', 'once'], {
    cwd: home,
    env: { ...process.env, CLANKUTILS_HOME: home },
  });
  const finished = once(child, 'close');
  try {
    await expect.poll(() => fs.readFileSync(log, 'utf8'), { timeout: 3000 }).toBe('xx');
    await wait(100);
  } finally {
    db.close();
  }
  expect((await finished)[0]).toBe(0);
  expect(fs.readFileSync(log, 'utf8')).toBe('xx');
});

it('rejects traversal, missing arguments and unknown flags before executing a command', () => {
  json(2, 'record', '../outside', '--', process.execPath, '-e', 'require("fs").writeFileSync("ran", "")');
  json(2, 'record', 'empty', '--');
  json(2, 'record', 'missing-separator', process.execPath);
  json(2, 'run', '--all', 'extra');
  json(2, 'list', '--bad');
  json(2, 'list', '');
  expect(fs.readdirSync(home)).toEqual([]);
});

it('ignores temporary files and refuses to replay symlinked fixtures', () => {
  json(0, 'record', 'sample', '--', process.execPath, '-e', '');
  fs.symlinkSync(fixture('sample'), fixture('link'));
  fs.writeFileSync(path.join(path.dirname(fixture('sample')), '.partial.tmp'), '');
  expect(json(0, 'list').cases).toEqual(['sample']);
  json(1, 'run', 'link');
});

it('reports missing or corrupt fixtures without echoing their contents', () => {
  json(1, 'run', 'absent');
  fs.mkdirSync(path.dirname(fixture('bad')), { recursive: true });
  fs.writeFileSync(fixture('bad'), 'broken synthetic data');
  expect(json(1, 'run', 'bad').message).not.toContain('synthetic');
  fs.writeFileSync(fixture('bad'), JSON.stringify({ command: [process.execPath, '-e', 'process.exit(0)'] }));
  json(1, 'run', 'bad');
});
