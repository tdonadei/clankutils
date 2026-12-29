import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildSync } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sessions-cli-'));
const cli = path.join(tmp, 'clank.mjs');
const past = 13222310400000000n; // 2020-01-01 in Chromium microseconds
const future = 15746918400000000n; // 2100-01-01
let home: string;
let state: string;
let config: string;
let envRoots: string | undefined;

beforeAll(() => {
  // CI runs tests before building dist.
  buildSync({
    entryPoints: ['bin/clank.ts'], outfile: cli, bundle: true, platform: 'node', format: 'esm', target: 'node24',
  });
});
beforeEach(() => {
  home = fs.mkdtempSync(path.join(tmp, 'home-'));
  state = path.join(home, 'state');
  config = path.join(home, '.config');
  envRoots = undefined;
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function run(...args: string[]) {
  const result = spawnSync(process.execPath, [cli, 'sessions', ...args], {
    env: {
      HOME: home, CLANKUTILS_HOME: state,
      XDG_CONFIG_HOME: config === path.join(home, '.config') ? undefined : config,
      CLANKUTILS_SESSIONS_ROOT: envRoots,
    },
    encoding: 'utf8',
  });
  expect(result.error).toBeUndefined();
  expect(result.stdout + result.stderr).not.toContain('fixture-marker');
  expect(result.stdout + result.stderr).not.toContain(home);
  return result;
}

function json(status: number, ...args: string[]) {
  const result = run(...args, '--json');
  expect(result.status).toBe(status);
  const payload = JSON.parse(result.stdout);
  if (status === 0 || status === 3) {
    expect(payload).toMatchObject({ ok: true, tool: 'sessions', meta: { duration_ms: expect.any(Number) } });
    return payload.data;
  }
  expect(payload).toMatchObject({ ok: false, error: { hint: expect.any(String), message: expect.any(String) } });
  return payload.error;
}

function profile(name = 'Default', browser = 'chromium') {
  const dir = path.join(config, browser, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function store(dir: string, times: bigint[], wal = false) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'Cookies'));
  if (wal) db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE cookies (expires_utc INTEGER, name TEXT, value TEXT, encrypted_value BLOB)');
  const insert = db.prepare(`
    INSERT INTO cookies VALUES (?, 'fixture-marker', 'fixture-marker', CAST('fixture-marker' AS BLOB))
  `);
  db.exec('BEGIN');
  for (const time of times) insert.run(time);
  db.exec('COMMIT');
  return db;
}

it('documents all three commands in text and JSON help', () => {
  const result = run('--help');
  expect(result.status).toBe(0);
  for (const cmd of ['list', 'check', 'doctor']) expect(result.stdout).toContain(`sessions ${cmd}`);
  expect(json(0, '--help').usage).toContain('--profile');
  expect(result.stdout).toContain('--root');
  expect(result.stdout).toContain('CLANKUTILS_SESSIONS_ROOT');
});

it('lists only browser profile directories and ignores symlinks and caches', () => {
  config = path.join(home, 'other config');
  const dir = profile();
  profile('Profile 2', 'google-chrome');
  profile('ShaderCache');
  fs.symlinkSync(dir, path.join(config, 'chromium', 'Profile 9'));
  expect(json(0, 'list').profiles).toEqual([
    { browser: 'chromium', name: 'Default' },
    { browser: 'google-chrome', name: 'Profile 2' },
  ]);
  expect(fs.existsSync(state)).toBe(false);
});

it('checks repeatable roots instead of the environment and defaults without exposing custom paths', () => {
  profile('Profile 7');
  envRoots = path.join(home, 'from-env');
  store(path.join(envRoots, 'Profile 6'), [future]).close();
  const first = path.join(home, 'fixture-marker:one');
  const second = path.join(home, 'fixture-marker two');
  store(path.join(first, 'Default'), [future]).close();
  store(path.join(second, 'Default', 'Network'), [past]).close();
  const roots = ['--root', first, '--root', second];
  expect(json(0, 'list', ...roots).profiles).toEqual([
    { browser: 'root-1', name: 'Default' },
    { browser: 'root-2', name: 'Default' },
  ]);
  expect(run('list', ...roots).stdout).toContain('root-2/Default');
  const data = json(3, 'check', ...roots, '--profile', 'Default');
  expect(data.profiles).toMatchObject([
    { browser: 'root-1', status: 'ok', store: 'Cookies' },
    { browser: 'root-2', status: 'expired', store: 'Network/Cookies' },
  ]);
  const saved = fs.readFileSync(path.join(state, 'sessions', 'last-check.json'), 'utf8');
  expect(saved).not.toContain('fixture-marker');
  expect(JSON.parse(saved)).toEqual(data);
  expect(json(3, 'doctor', ...roots)).toEqual({ profiles: 2, readable_stores: 2, stale_profiles: 1 });
});

it('uses a single environment root or a colon-separated list and deduplicates paths', () => {
  profile();
  store(path.join(home, 'chrome-profile', 'Profile 1'), [future]).close();
  const second = path.join(home, 'fixture-marker two');
  store(path.join(second, 'Profile 2'), [0n]).close();
  envRoots = '~/chrome-profile/';
  expect(json(0, 'list').profiles).toEqual([{ browser: 'root-1', name: 'Profile 1' }]);
  envRoots += `:${path.join(home, 'chrome-profile')}/.:${second}`;
  expect(json(0, 'doctor')).toEqual({ profiles: 2, readable_stores: 2, stale_profiles: 0 });
  expect(json(0, 'check', '--profile', 'Profile 2').profiles).toMatchObject([
    { browser: 'root-2', name: 'Profile 2', status: 'ok', cookies: { session_only: 1 } },
  ]);
});

it('does not fall back to default profiles for absent or symlinked custom roots', () => {
  store(profile(), [future]).close();
  const link = path.join(home, 'fixture-marker');
  fs.symlinkSync(path.join(config, 'chromium'), link);
  envRoots = `~/fixture-marker/:${path.join(home, 'missing')}`;
  expect(json(0, 'list').profiles).toEqual([]);
  expect(json(3, 'check').profiles).toEqual([]);
});

it('rejects empty environment path entries without treating them as the working directory', () => {
  envRoots = `${home}/fixture-marker::${home}`;
  expect(json(2, 'list').code).toBe('usage');
  expect(json(0, 'list', '--root', home).profiles).toEqual([]);
});

it('filters by name, samples only expiry metadata, and persists a private report', () => {
  profile();
  const dir = profile('Profile 1', 'google-chrome');
  store(path.join(dir, 'Network'), [past, 0n, future], true).close();
  const at = new Date('2024-02-03T00:00:00Z');
  fs.utimesSync(path.join(dir, 'Network', 'Cookies'), at, at);
  fs.utimesSync(dir, at, at);
  const data = json(0, 'check', '--profile', 'Profile 1');
  expect(data.profiles).toEqual([{
    browser: 'google-chrome', name: 'Profile 1', store: 'Network/Cookies', status: 'ok',
    last_write: at.toISOString(),
    cookies: { sampled: 3, expired: 1, session_only: 1, next_expiry: '2100-01-01T00:00:00.000Z' },
  }]);
  expect(fs.readdirSync(path.join(dir, 'Network'))).toEqual(['Cookies']);
  const file = path.join(state, 'sessions', 'last-check.json');
  expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  const saved = fs.readFileSync(file, 'utf8');
  expect(saved).not.toContain('fixture-marker');
  expect(JSON.parse(saved)).toEqual(data);
  expect(run('check', '--profile', 'Profile 1').stdout).toContain('2100-01-01');
});

it('reads live WAL updates and treats a session cookie as unexpired', () => {
  const db = store(profile(), [0n], true);
  try {
    expect(json(0, 'check').profiles[0]).toMatchObject({
      store: 'Cookies', status: 'ok', cookies: { session_only: 1, next_expiry: null },
    });
    db.exec('DELETE FROM cookies');
    expect(json(3, 'check').profiles[0].status).toBe('empty');
  } finally {
    db.close();
  }
});

it('bounds the sample without missing a valid cookie after many expired rows', () => {
  store(profile(), [...Array(101).fill(past), future]).close();
  expect(json(0, 'check').profiles[0].cookies).toMatchObject({ sampled: 100, expired: 99 });
});

it('includes the nearest expiry when more than 100 cookies are valid', () => {
  store(profile(), [...Array(100).fill(future), 15715382400000000n]).close();
  expect(json(0, 'check').profiles[0].cookies.next_expiry).toBe('2099-01-01T00:00:00.000Z');
});

it('signals missing and expired stores, reports both and refreshes last-check', () => {
  const dir = profile();
  store(profile('Profile 3'), [past]).close();
  const report = json(3, 'check');
  expect(report.profiles).toEqual(expect.arrayContaining([
    expect.objectContaining({ store: null, status: 'missing', cookies: null }),
    expect.objectContaining({
      store: 'Cookies', status: 'expired',
      cookies: expect.objectContaining({ sampled: 1, expired: 1, next_expiry: null }),
    }),
  ]));
  expect(fs.readdirSync(dir)).toEqual([]);
  expect(json(3, 'check', '--profile', 'Profile 3').profiles).toHaveLength(1);
  const saved = JSON.parse(fs.readFileSync(path.join(state, 'sessions', 'last-check.json'), 'utf8'));
  expect(saved.profiles).toHaveLength(1);
  expect(fs.readdirSync(path.join(state, 'sessions'))).toEqual(['last-check.json']);
});

it('counts readable and stale profiles even with a damaged store', () => {
  store(profile(), [future]).close();
  expect(json(0, 'doctor')).toEqual({ profiles: 1, readable_stores: 1, stale_profiles: 0 });
  store(profile('Profile 2'), [past]).close();
  profile('Profile 3');
  fs.writeFileSync(path.join(profile('Profile 4'), 'Cookies'), 'fixture-marker');
  expect(json(3, 'doctor')).toEqual({ profiles: 4, readable_stores: 2, stale_profiles: 3 });
  expect(json(3, 'check', '--profile', 'Profile 4').profiles[0].status).toBe('unreadable');
});

it('does not follow store or Network symlinks', () => {
  const dir = profile();
  const outside = path.join(home, 'other');
  store(outside, [future]).close();
  fs.symlinkSync(outside, path.join(dir, 'Network'));
  fs.symlinkSync(path.join(outside, 'Cookies'), path.join(profile('Profile 2'), 'Cookies'));
  expect(json(3, 'check').profiles).toMatchObject([{ status: 'unreadable' }, { status: 'unreadable' }]);
});

it('refuses to follow a symlink redirecting report writes', () => {
  fs.mkdirSync(state);
  fs.symlinkSync(home, path.join(state, 'sessions'));
  expect(json(1, 'check').code).toBe('runtime');
  expect(fs.existsSync(path.join(home, 'last-check.json'))).toBe(false);
});

it('signals an empty VM or unmatched profile without echoing user input', () => {
  expect(json(0, 'list').profiles).toEqual([]);
  expect(json(3, 'check').profiles).toEqual([]);
  expect(json(3, 'doctor')).toEqual({ profiles: 0, readable_stores: 0, stale_profiles: 0 });
  profile();
  expect(json(3, 'check', '--profile', 'fixture-marker').profiles).toEqual([]);
});

it('rejects invalid syntax with a usage envelope', () => {
  for (const args of [
    [], ['extra'], ['list', '--profile', 'Default'], ['doctor', '--bogus'],
    ['check', '--profile'], ['check', '--profile', '--bad'],
    ['list', '--root'], ['doctor', '--root', ''], ['check', '--root', '--profile', 'Default'],
    ['check', '--profile', 'Default', '--profile', 'Default'],
  ]) {
    expect(json(2, ...args).code).toBe('usage');
  }
});

it('reports state write errors without leaking paths or database content', () => {
  store(profile(), [future]).close();
  fs.writeFileSync(state, '');
  expect(json(1, 'check').code).toBe('runtime');
});
