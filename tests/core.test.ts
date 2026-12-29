import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXIT_CHECK,
  EXIT_OK,
  EXIT_RUNTIME,
  EXIT_USAGE,
  TOOLS,
  defaultHome,
  failure,
  findTool,
  openSqlite,
  pragmaValue,
  resolveHome,
  success,
} from '../packages/core/index';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clankutils-'));
  temps.push(dir);
  return dir;
}

describe('exit codes', () => {
  it('uses the documented values', () => {
    expect(EXIT_OK).toBe(0);
    expect(EXIT_RUNTIME).toBe(1);
    expect(EXIT_USAGE).toBe(2);
    expect(EXIT_CHECK).toBe(3);
  });
});

describe('json envelope', () => {
  it('formats success and failure', () => {
    const startedAt = Date.now() - 5;
    const ok = success('list', { tools: [] }, startedAt);
    expect(ok.ok).toBe(true);
    expect(ok.tool).toBe('list');
    expect(ok.data).toEqual({ tools: [] });
    expect(ok.meta.duration_ms).toBeGreaterThanOrEqual(5);

    const err = failure('usage', 'unknown command: nope', 'Run clank --help');
    expect(err).toEqual({
      ok: false,
      error: {
        code: 'usage',
        message: 'unknown command: nope',
        hint: 'Run clank --help',
      },
    });
  });
});

describe('CLANKUTILS_HOME', () => {
  it('defaults to ~/.local/share/clankutils', () => {
    expect(resolveHome({}, '/tmp/home')).toBe(path.join('/tmp/home', '.local', 'share', 'clankutils'));
    expect(defaultHome('/tmp/home')).toBe(path.join('/tmp/home', '.local', 'share', 'clankutils'));
  });

  it('honors CLANKUTILS_HOME', () => {
    expect(resolveHome({ CLANKUTILS_HOME: '/var/lib/clankutils' }, '/tmp/home')).toBe('/var/lib/clankutils');
  });
});

describe('sqlite', () => {
  it('opens a WAL database with busy_timeout', () => {
    const dbPath = path.join(tempDir(), 'core.db');
    const db = openSqlite(dbPath);
    expect(String(pragmaValue(db, 'journal_mode')).toLowerCase()).toBe('wal');
    expect(Number(pragmaValue(db, 'busy_timeout'))).toBe(5000);
    db.close();
  });
});

describe('catalog', () => {
  it('lists the ten planned tools', () => {
    expect(TOOLS).toHaveLength(10);
    expect(TOOLS.every((tool) => tool.status === 'planned')).toBe(true);
    expect(TOOLS.map((tool) => tool.name)).toEqual([
      'preflight',
      'watch',
      'index',
      'rolodex',
      'board',
      'media',
      'books',
      'sessions',
      'eval',
      'meter',
    ]);
    expect(findTool('rolodex')?.name).toBe('rolodex');
  });
});
