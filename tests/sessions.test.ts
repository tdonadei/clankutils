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
  expect(result.stdout).toMatch(/expiry.*login/i);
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

it('finds a nested Default once and gives explicitly selected roots their own labels', () => {
  const root = path.join(home, 'fixture-marker');
  const fork = path.join(root, 'Fork-10');
  store(path.join(fork, 'Default'), [future]).close();
  envRoots = root;
  expect(json(0, 'list').profiles).toEqual([{ browser: 'root-1', name: 'Default' }]);
  expect(json(0, 'check', '--profile', 'Default').profiles).toMatchObject([
    { browser: 'root-1', name: 'Default', status: 'ok' },
  ]);
  const roots = ['--root', root, '--root', fork, '--root', root];
  expect(json(0, 'list', ...roots).profiles).toEqual([{ browser: 'root-2', name: 'Default' }]);
  expect(json(0, 'doctor', ...roots)).toEqual({ profiles: 1, readable_stores: 1, stale_profiles: 0 });
});

it('keeps direct and nested Default profiles that share a cookie store', () => {
  const root = path.join(config, 'chromium');
  store(path.join(root, 'Default'), [future]).close();
  const fork = path.join(root, 'Fork-10');
  fs.mkdirSync(path.join(fork, 'Default'), { recursive: true });
  fs.symlinkSync('../../Default/Cookies', path.join(fork, 'Default', 'Cookies'));

  const args = ['--root', '~/.config/chromium'];
  expect(json(0, 'list', ...args).profiles).toEqual([
    { browser: 'root-1', name: 'Default' },
    { browser: 'root-1.1', name: 'Default' },
  ]);
  expect(json(0, 'check', ...args, '--profile', 'Default').profiles).toMatchObject([
    { browser: 'root-1', status: 'ok', cookies: { sampled: 1 } },
    { browser: 'root-1.1', status: 'ok', cookies: { sampled: 1 } },
  ]);
  const overlap = [...args, '--root', root, '--root', fork];
  expect(json(0, 'list', ...overlap).profiles).toEqual([
    { browser: 'root-1', name: 'Default' },
    { browser: 'root-2', name: 'Default' },
  ]);
  const counts = { profiles: 2, readable_stores: 2, stale_profiles: 0 };
  expect(json(0, 'doctor', ...overlap)).toEqual(counts);
  expect(json(0, 'doctor')).toEqual(counts);
});

it('limits discovery to one level of real user-data directories with Default or Local State', () => {
  const root = path.join(config, 'chromium');
  profile('Default', 'chromium/fixture-marker-a');
  const second = profile('Profile 2', 'chromium/fixture-marker-b');
  fs.writeFileSync(path.join(second, '..', 'Local State'), '');
  profile('Profile 3', 'chromium/unmarked');
  profile('Default', 'chromium/deep/child');
  const outside = profile('Default', 'outside');
  fs.symlinkSync(path.dirname(outside), path.join(root, 'redirect'));
  fs.symlinkSync(root, path.join(root, 'loop'));
  fs.symlinkSync(outside, path.join(root, 'unmarked', 'Default'));
  fs.symlinkSync(path.join(second, '..', 'Local State'), path.join(root, 'unmarked', 'Local State'));
  const nested = [
    { browser: 'chromium.1', name: 'Default' },
    { browser: 'chromium.2', name: 'Profile 2' },
  ];
  expect(json(0, 'list').profiles).toEqual(nested);
  profile('Profile 4');
  expect(json(0, 'list').profiles).toEqual([{ browser: 'chromium', name: 'Profile 4' }, ...nested]);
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

it('reads a relative cookie link within a default root and uses the target modification time', () => {
  const dir = profile();
  const target = path.join(dir, 'fixture-marker');
  store(target, [future]).close();
  fs.symlinkSync('fixture-marker/Cookies', path.join(dir, 'Cookies'));
  const at = new Date('2040-01-01T00:00:00Z');
  fs.utimesSync(path.join(target, 'Cookies'), at, at);
  expect(json(0, 'check').profiles[0]).toMatchObject({
    store: 'Cookies', status: 'ok', last_write: at.toISOString(), cookies: { sampled: 1 },
  });
});

it('reads the linked Network/Cookies target and its live WAL under an explicit root', () => {
  const dir = profile();
  const target = path.join(home, 'fixture-marker');
  const db = store(target, [0n], true);
  try {
    fs.mkdirSync(path.join(dir, 'Network'));
    fs.symlinkSync(path.join(target, 'Cookies'), path.join(dir, 'Network', 'Cookies'));
    store(dir, [past]).close();
    expect(json(0, 'check', '--root', path.dirname(dir)).profiles[0]).toMatchObject({
      status: 'ok', store: 'Network/Cookies', cookies: { session_only: 1 },
    });
    envRoots = path.dirname(dir);
    expect(json(0, 'doctor')).toEqual({ profiles: 1, readable_stores: 1, stale_profiles: 0 });
  } finally {
    db.close();
  }
});

it('reports dangling, looping, non-file and unsafe journal targets as unreadable', () => {
  const dir = profile();
  const target = path.join(home, 'fixture-marker');
  store(target, [future]).close();
  fs.symlinkSync('missing', path.join(dir, 'Cookies'));
  fs.symlinkSync('Cookies', path.join(profile('Profile 1'), 'Cookies'));
  fs.symlinkSync(target, path.join(profile('Profile 2'), 'Cookies'));
  fs.symlinkSync(path.join(target, 'Cookies'), path.join(profile('Profile 3'), 'Cookies'));
  fs.symlinkSync('Cookies', path.join(target, 'Cookies-shm'));
  const data = json(3, 'check', '--root', path.dirname(dir));
  expect(data.profiles).toHaveLength(4);
  for (const p of data.profiles) expect(p).toMatchObject({ store: 'Cookies', status: 'unreadable', cookies: null });
});

it('rejects linked Network directories and external store links during automatic discovery', () => {
  const dir = profile();
  const outside = path.join(home, 'other');
  store(outside, [future]).close();
  fs.symlinkSync(outside, path.join(dir, 'Network'));
  fs.symlinkSync(path.join(outside, 'Cookies'), path.join(profile('Profile 2'), 'Cookies'));
  expect(json(3, 'check').profiles).toMatchObject([{ status: 'unreadable' }, { status: 'unreadable' }]);
  expect(json(3, 'check', '--root', path.dirname(dir)).profiles).toMatchObject([
    { status: 'unreadable' }, { status: 'ok' },
  ]);
});

it('refuses to follow a symlink redirecting report writes', () => {
  fs.mkdirSync(state);
  fs.symlinkSync(home, path.join(state, 'sessions'));
  expect(json(1, 'check').code).toBe('runtime');
  expect(fs.existsSync(path.join(home, 'last-check.json'))).toBe(false);
});

it('explains missing local stores separately from an unmatched --profile', () => {
  const roots = [{ browser: 'chromium', reason: 'missing' }, { browser: 'google-chrome', reason: 'missing' }];
  expect(json(0, 'list')).toMatchObject({ profiles: [], roots });
  expect(json(3, 'check')).toMatchObject({ profiles: [], roots });
  expect(json(3, 'doctor')).toMatchObject({ profiles: 0, readable_stores: 0, stale_profiles: 0, roots });
  profile();
  expect(json(3, 'check', '--profile', 'fixture-marker')).toMatchObject({
    profiles: [], roots: [{ browser: 'chromium', reason: 'no_match' }, roots[1]],
  });
});

it('gives private per-root reasons and a remote store hint in empty results and saved reports', () => {
  profile();
  const missing = path.join(home, 'fixture-marker');
  const invalid = path.join(home, 'fixture-marker-file');
  fs.writeFileSync(invalid, '');
  const empty = path.join(home, 'fixture-marker-empty');
  fs.mkdirSync(empty);
  const args = ['--root', missing, '--root', invalid, '--root', empty];
  const roots = [
    { browser: 'root-1', reason: 'missing' },
    { browser: 'root-2', reason: 'unreadable' },
    { browser: 'root-3', reason: 'no_profiles' },
  ];
  for (const cmd of ['list', 'check', 'doctor']) {
    const data = json(cmd === 'list' ? 0 : 3, cmd, ...args);
    expect(data.roots).toEqual(roots);
    expect(data.hint).toMatch(/managed.*private.*remote/i);
    expect(data.hint).toContain('--root');
    const human = run(cmd, ...args).stdout;
    expect(human).toMatch(/root-2.*unreadable/);
    expect(human).toMatch(/remote/i);
  }
  const saved = fs.readFileSync(path.join(state, 'sessions', 'last-check.json'), 'utf8');
  expect(saved).not.toContain('fixture-marker');
  expect(JSON.parse(saved).roots).toEqual(roots);
});

it.skipIf(process.getuid?.() === 0)('isolates directory read errors from other roots', () => {
  const blocked = path.join(home, 'fixture-marker');
  fs.mkdirSync(path.join(blocked, 'Default'), { recursive: true });
  fs.chmodSync(blocked, 0o000);
  try {
    const dir = profile();
    store(dir, [future]).close();
    const good = path.dirname(dir);
    expect(json(0, 'list', '--root', blocked).roots).toEqual([{ browser: 'root-1', reason: 'unreadable' }]);
    expect(json(0, 'list', '--root', blocked, '--root', good).profiles).toEqual([
      { browser: 'root-2', name: 'Default' },
    ]);
    fs.chmodSync(blocked, 0o400);
    expect(json(3, 'check', '--root', blocked).roots).toEqual([{ browser: 'root-1', reason: 'unreadable' }]);
    expect(json(0, 'doctor', '--root', blocked, '--root', good).profiles).toBe(1);
  } finally {
    fs.chmodSync(blocked, 0o700);
  }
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
