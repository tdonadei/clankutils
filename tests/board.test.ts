import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { buildSync } from 'esbuild';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-board-'));
const cli = path.join(root, 'clank.mjs');
let home: string;

beforeAll(() => {
  // The suite runs before npm run build. Exercise the current dispatcher in its own bundle.
  buildSync({
    entryPoints: ['bin/clank.ts'], outfile: cli, bundle: true,
    platform: 'node', format: 'esm', target: 'node24',
  });
});
beforeEach(() => {
  home = fs.mkdtempSync(path.join(root, 'home-'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function run(args: string[], status = 0) {
  const result = spawnSync(process.execPath, [cli, 'board', ...args], {
    env: { ...process.env, CLANKUTILS_HOME: home }, encoding: 'utf8',
  });
  expect(result.status, result.stderr || result.stdout).toBe(status);
  return result.stdout;
}

function json(...args: string[]) {
  const result = JSON.parse(run([...args, '--json']));
  expect(result).toMatchObject({ ok: true, tool: 'board', meta: { duration_ms: expect.any(Number) } });
  return result.data;
}

async function concurrent(...args: string[]) {
  const { stdout } = await promisify(execFile)(process.execPath, [cli, 'board', ...args, '--json'], {
    env: { ...process.env, CLANKUTILS_HOME: home },
  });
  return JSON.parse(stdout).data;
}

describe('clank board', () => {
  it('explains the commands without opening the database', () => {
    const help = json('--help');
    expect(help.status).toBe('available');
    expect(help.usage).toBe(run(['--help']));
    for (const command of ['status', 'checklist add', 'checklist check', 'checklist list',
      'digest write', 'digest latest', 'put', 'get']) {
      expect(help.usage).toContain(command);
    }
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('shares checklist state across processes and counts only open items', () => {
    expect(json('status')).toEqual({ open_items: 0, latest_digest_at: null, artifact_count: 0 });
    const item = json('checklist', 'add', "Review today's plan");
    expect(item).toEqual({ id: 1, title: "Review today's plan", checked: false });
    const second = json('checklist', 'add', 'Post notes');
    expect(json('checklist', 'list').items).toEqual([item, second]);
    const checked = { ...item, checked: true };
    expect(json('checklist', 'check', '1')).toEqual(checked);
    expect(json('checklist', 'check', '1')).toEqual(checked);
    expect(json('checklist', 'list').items).toEqual([checked, second]);
    expect(json('status').open_items).toBe(1);
  });

  it('reads the last digest and its timestamp from another process', () => {
    expect(json('digest', 'latest')).toEqual({ digest: null });
    json('digest', 'write', 'Started');
    const { digest } = json('digest', 'write', 'Done\nNext step');
    expect(digest.text).toBe('Done\nNext step');
    expect(new Date(digest.created_at).toISOString()).toBe(digest.created_at);
    expect(json('digest', 'latest')).toEqual({ digest });
    expect(json('status').latest_digest_at).toBe(digest.created_at);
  });

  it('accepts one literal title or digest after -- and parses options before it', () => {
    const added = JSON.parse(run(['checklist', 'add', '--json', '--', '- Review']));
    expect(added.data.title).toBe('- Review');
    expect(json('checklist', 'list').items).toEqual([added.data]);
    expect(run(['digest', 'write', '--', '- Done'])).toBe('- Done\n');
    expect(json('digest', 'latest').digest.text).toBe('- Done');
  });

  it('treats help and JSON flags as text only after --', () => {
    expect(json('digest', 'write', '--help').usage).toContain('digest write');
    expect(run(['digest', 'write', '--', '--json'])).toBe('--json\n');
    expect(json('digest', 'latest').digest.text).toBe('--json');
    const result = JSON.parse(run(['--json', 'checklist', 'add', '--', '--help']));
    expect(result.data.title).toBe('--help');
  });

  it('writes complete JSON when a checklist exceeds the stdout pipe buffer', () => {
    const title = 'a'.repeat(100_000);
    for (let i = 0; i < 4; i++) run(['checklist', 'add', title]);
    expect(json('checklist', 'list').items).toHaveLength(4);
  });

  it('stores an independent file, prints its path and hash, and replaces a key atomically', () => {
    const source = path.join(home, 'input file');
    const bytes = Buffer.from([255, 0, 1]);
    fs.writeFileSync(source, bytes);
    const key = '../input file';
    const saved = json('put', key, source);
    fs.writeFileSync(source, 'changed');
    expect(saved.key).toBe(key);
    expect(new Date(saved.updated_at).toISOString()).toBe(saved.updated_at);
    expect(path.dirname(saved.path)).toBe(path.join(home, 'board', 'artifacts'));
    expect(fs.readFileSync(saved.path)).toEqual(bytes);
    expect(saved.sha256).toBe('942e1e2a66a427b6551732f758bc314f22b9cdec9365a3425c9184de299392b5');
    expect(json('get', key)).toEqual(saved);
    const output = run(['get', key]);
    expect(output).toContain(saved.path);
    expect(output).toContain(saved.sha256);
    const replacement = json('put', key, source);
    expect(json('get', key)).toEqual(replacement);
    expect(fs.readFileSync(replacement.path, 'utf8')).toBe('changed');
    expect(json('status').artifact_count).toBe(1);
  });

  it('keeps all concurrent writes to a fresh WAL database', async () => {
    const titles = Array.from({ length: 8 }, (_, i) => `item ${i}`);
    await Promise.all(titles.map((title) => concurrent('checklist', 'add', title)));
    const { items } = json('checklist', 'list');
    expect(items.map((item: { title: string }) => item.title).sort()).toEqual(titles);
  });

  it('waits for a competing writer before saving a digest', async () => {
    json('status');
    const db = new DatabaseSync(path.join(home, 'board', 'board.db'));
    db.exec('BEGIN IMMEDIATE');
    const release = setTimeout(() => db.exec('COMMIT'), 350);
    try {
      expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
      await concurrent('digest', 'write', 'Queued');
      expect(json('digest', 'latest').digest.text).toBe('Queued');
    } finally {
      clearTimeout(release);
      db.close();
    }
  });

  it('keeps the hash and file paired when puts race for one key', async () => {
    const versions = await Promise.all(['one', 'two', 'three'].map(async (value) => {
      const source = path.join(home, value);
      fs.writeFileSync(source, value);
      const result = await concurrent('put', 'report', source);
      expect(fs.readFileSync(result.path, 'utf8')).toBe(value);
      expect(result.sha256).toBe(createHash('sha256').update(value).digest('hex'));
      return result;
    }));
    expect(versions).toContainEqual(json('get', 'report'));
    expect(json('status').artifact_count).toBe(1);
  });

  it.each([
    ['status', '--unknown'], ['checklist', 'check', '1x'], ['checklist', 'add', ' '],
    ['checklist', 'add', '--unknown'], ['digest', 'write', '-oops'],
    ['digest', 'write'], ['put', 'key'], ['get', 'key', 'extra'], ['unknown'],
  ])('rejects invalid arguments for %s (case %#)', (...args) => {
    const result = JSON.parse(run([...args, '--json'], 2));
    expect(result).toMatchObject({ ok: false, error: { code: 'usage', hint: expect.any(String) } });
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('rejects missing, blank or extra text after --', () => {
    for (const tail of [[], [' '], ['- title', 'extra']]) {
      const result = JSON.parse(run(['checklist', 'add', '--json', '--', ...tail], 2));
      expect(result.error.code).toBe('usage');
    }
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('reports missing items, keys and source files with a hint', () => {
    for (const args of [['checklist', 'check', '1'], ['get', 'missing'], ['put', 'key', path.join(home, 'missing')]]) {
      const result = JSON.parse(run([...args, '--json'], 1));
      expect(result).toEqual({
        ok: false, error: { code: expect.any(String), message: expect.any(String), hint: expect.any(String) },
      });
    }
    expect(json('status').artifact_count).toBe(0);
  });
});
