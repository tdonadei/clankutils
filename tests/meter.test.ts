import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { buildSync } from 'esbuild';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-meter-'));
const cli = path.join(root, 'clank.mjs');
let home: string;

beforeAll(() => {
  // The repository tests run before the distribution build.
  buildSync({ entryPoints: ['bin/clank.ts'], outfile: cli, platform: 'node', format: 'esm', bundle: true });
  fs.symlinkSync(cli, path.join(root, 'clank-meter'));
});
beforeEach(() => {
  home = fs.mkdtempSync(path.join(root, 'home-'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function run(args: string[], status = 0, entry = cli) {
  const result = spawnSync(process.execPath, [entry, ...args], {
    env: { CLANKUTILS_HOME: home },
    encoding: 'utf8',
    maxBuffer: 2 * 1024 * 1024,
  });
  expect(result.status, result.stdout + result.stderr).toBe(status);
  return result.stdout;
}

function meter(...args: string[]) {
  const payload = JSON.parse(run(['meter', ...args, '--json']));
  expect(payload).toMatchObject({ ok: true, tool: 'meter', meta: { duration_ms: expect.any(Number) } });
  return payload.data;
}

function rows(query: string) {
  const db = new DatabaseSync(path.join(home, 'meter', 'meter.db'), { readOnly: true });
  try {
    return db.prepare(query).all();
  } finally {
    db.close();
  }
}

it('documents each command through the dispatcher and standalone symlink without creating state', () => {
  const usage = run(['meter', '--help']);
  for (const command of ['record', 'report', 'disk']) {
    expect(usage).toContain(`clank meter ${command}`);
  }
  const { data } = JSON.parse(run(['--json', '-h'], 0, path.join(root, 'clank-meter')));
  expect(data).toMatchObject({ status: 'available', usage });
  expect(fs.readdirSync(home)).toEqual([]);
});

it('appends each event with its UTC timestamp in the shared home', () => {
  const events = ['ok', 'ok'].map(() => meter('record', "daily's task", '--status', 'ok'));
  for (const event of events) {
    expect(event).toEqual({ name: "daily's task", status: 'ok', recorded_at: expect.any(String) });
    expect(new Date(event.recorded_at).toISOString()).toBe(event.recorded_at);
  }
  expect(rows('SELECT name, status, recorded_at FROM events ORDER BY rowid')).toEqual(events);
  expect(rows('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
});

it('reports an empty history, then independent counts and numeric rates for each routine', () => {
  expect(meter('report')).toEqual({ routines: [] });
  run(['meter', 'record', 'sync', '--status', 'fail']);
  for (const status of ['ok', 'fail', 'ok', 'nochange']) {
    meter('record', 'backup', '--status', status);
  }
  expect(meter('report').routines).toEqual([
    { name: 'backup', total: 4, counts: { ok: 2, fail: 1, nochange: 1 }, rates: { ok: 0.5, fail: 0.25, nochange: 0.25 } },
    { name: 'sync', total: 1, counts: { ok: 0, fail: 1, nochange: 0 }, rates: { ok: 0, fail: 1, nochange: 0 } },
  ]);
  expect(run(['meter', 'report'])).toMatch(/backup.*ok 2 .*50%.*fail 1 .*25%.*nochange 1 .*25%/);
});

it('keeps appends from concurrent processes on first use', async () => {
  await Promise.all(Array.from({ length: 6 }, () =>
    promisify(execFile)(process.execPath, [cli, 'meter', 'record', 'scan', '--status', 'nochange'], {
      env: { CLANKUTILS_HOME: home },
    })));
  expect(meter('report').routines[0].counts.nochange).toBe(6);
});

it('writes a complete JSON report even when the output exceeds the pipe buffer', () => {
  meter('report');
  const db = new DatabaseSync(path.join(home, 'meter', 'meter.db'));
  try {
    db.exec(`
      WITH RECURSIVE series(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM series WHERE n < 4000)
      INSERT INTO events (name, status, recorded_at)
      SELECT 'routine-' || n, 'ok', '2026-01-01T00:00:00.000Z' FROM series
    `);
  } finally {
    db.close();
  }
  expect(meter('report').routines).toHaveLength(4000);
});

it('samples /workspace and counts only cached file bytes, ignoring symlinks and other state', () => {
  if (!fs.existsSync('/workspace')) {
    const payload = JSON.parse(run(['meter', 'disk', '--json'], 1));
    expect(payload.error).toMatchObject({ code: 'runtime', hint: expect.stringContaining('/workspace') });
    return;
  }
  expect(meter('disk').cache.size_bytes).toBe(0);
  const cache = path.join(home, 'cache');
  fs.mkdirSync(path.join(cache, 'media'), { recursive: true });
  fs.writeFileSync(path.join(cache, 'media', 'clip'), '12345');
  fs.writeFileSync(path.join(cache, 'item'), 'ab');
  fs.symlinkSync(home, path.join(cache, 'loop'));
  fs.symlinkSync(path.join(cache, 'item'), path.join(cache, 'alias'));
  const sample = meter('disk');
  expect(sample.cache).toEqual({ path: cache, size_bytes: 7 });
  const stats = fs.statfsSync('/workspace');
  expect(sample.workspace.path).toBe('/workspace');
  expect(sample.workspace.total_bytes).toBe(stats.blocks * stats.bsize);
  expect(sample.workspace.used_bytes).toBeGreaterThan(0);
  expect(sample.workspace.available_bytes).toBeGreaterThanOrEqual(0);
  expect(sample.workspace.used_bytes + sample.workspace.available_bytes).toBeLessThanOrEqual(sample.workspace.total_bytes);
  expect(rows('SELECT recorded_at, cache_bytes FROM disk_samples ORDER BY rowid')).toEqual([
    { recorded_at: expect.any(String), cache_bytes: 0 },
    { recorded_at: sample.recorded_at, cache_bytes: 7 },
  ]);
});

it('rejects malformed invocations before opening the database', () => {
  for (const args of [
    [], ['unknown'], ['record', 'job'], ['record', ' ', '--status', 'ok'],
    ['record', 'job', '--status', 'other'], ['record', '--bad', '--status', 'ok'],
    ['record', 'job', '--status', 'ok', '--status', 'fail'], ['report', '--bad'], ['disk', 'extra'],
  ]) {
    const payload = JSON.parse(run(['--json', 'meter', ...args], 2));
    expect(payload).toMatchObject({
      ok: false, error: { code: 'usage', message: expect.any(String), hint: expect.stringContaining('--help') },
    });
  }
  expect(fs.readdirSync(home)).toEqual([]);
});

it('returns a runtime error with a hint when the database directory is blocked', () => {
  fs.writeFileSync(path.join(home, 'meter'), 'file');
  expect(JSON.parse(run(['meter', 'report', '--json'], 1))).toMatchObject({
    ok: false, error: { code: 'runtime', message: expect.any(String), hint: expect.stringContaining('CLANKUTILS_HOME') },
  });
});
