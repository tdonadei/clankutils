import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { tool } from '../packages/watch';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-watch-'));
const bin = path.join(dir, 'clank.mjs');
type Page = [type: string, body: string | Buffer] | ((res: ServerResponse) => void);
const pages = new Map<string, Page>();
const server = createServer((req, res) => {
  const page = pages.get(req.url!);
  if (typeof page === 'function') return page(res);
  if (page) res.writeHead(200, { 'Content-Type': page[0] }).end(page[1]);
  else res.writeHead(503).end();
});
let url: string;
let home: string;

beforeAll(async () => {
  await build({ entryPoints: ['bin/clank.ts'], outfile: bin, bundle: true, platform: 'node', format: 'esm' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing fixture port');
  url = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
  home = fs.mkdtempSync(path.join(dir, 'home-'));
  pages.set('/page', ['text/html', '<p>red</p>']);
});

afterEach(() => pages.clear());

afterAll(async () => {
  await server[Symbol.asyncDispose]();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function cli(args: string[], exit = 0, env: NodeJS.ProcessEnv = {}) {
  const child = spawn(process.execPath, [bin, 'watch', ...args, '--json'], {
    env: { ...process.env, CLANKUTILS_HOME: home, ...env },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  const [code] = await once(child, 'close');
  expect(code, stderr || stdout).toBe(exit);
  const payload = JSON.parse(stdout);
  if (exit === 0 || exit === 3) {
    expect(payload).toMatchObject({ ok: true, tool: 'watch', meta: { duration_ms: expect.any(Number) } });
    return payload.data;
  }
  expect(payload).toMatchObject({ ok: false, error: { message: expect.any(String), hint: expect.any(String) } });
  return payload;
}

function snapshots() {
  const db = new DatabaseSync(path.join(home, 'watch', 'watch.db'), { readOnly: true });
  try {
    return db.prepare('SELECT * FROM snapshots ORDER BY target_id').all();
  } finally {
    db.close();
  }
}

it('persists one target across duplicate adds and removes it with its snapshot', async () => {
  const add = ['add', url + '/page', '--kind', 'html'];
  const { target } = await cli(add);
  expect(target).toMatchObject({ id: 1, kind: 'html', url: url + '/page', created_at: expect.any(String) });
  expect(await cli(add)).toEqual({ target });
  expect(await cli(['list'])).toEqual({ targets: [target] });
  await cli(['check']);
  expect(snapshots()).toHaveLength(1);
  expect(await cli(['remove', '1'])).toEqual({ id: 1, removed: true });
  expect(await cli(['list'])).toEqual({ targets: [] });
  expect(snapshots()).toEqual([]);
});

it('records a new page, reports no change on repeat, then summarizes the changed range', async () => {
  await cli(['add', url + '/page']);
  const { results } = await cli(['check']);
  expect(results).toMatchObject([{ id: 1, status: 'new', hash: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
  expect(snapshots()).toMatchObject([{ target_id: 1, body: 'red', hash: results[0].hash }]);
  expect((await cli(['check'])).results).toMatchObject([{ status: 'unchanged', hash: results[0].hash }]);
  pages.set('/page', ['text/html', '<p>blue</p>']);
  const changed = await cli(['check']);
  expect(changed.results).toMatchObject([{
    status: 'changed',
    diff: { offset_bytes: 0, removed_bytes: 3, added_bytes: 4, preview: ['- red', '+ blue'] },
  }]);
  expect(changed.results[0].hash).not.toBe(results[0].hash);
  expect((await cli(['check'])).results).toMatchObject([{ status: 'unchanged' }]);
});

it('returns only hash changes and still records first snapshots in changed-only mode', async () => {
  pages.set('/json', ['application/json', '{"n":1}']);
  await cli(['add', url + '/page']);
  await cli(['add', url + '/json']);
  const check = ['check', '--changed-only'];
  expect(await cli(check)).toEqual({ results: [] });
  pages.set('/json', ['application/json', '{"n":2}']);
  pages.set('/feed', ['application/rss+xml', '<rss><channel><title>News</title></channel></rss>']);
  await cli(['add', url + '/feed']);
  expect((await cli(check)).results).toMatchObject([{
    id: 2, status: 'changed', diff: { offset_bytes: 5, removed_bytes: 1, added_bytes: 1 },
  }]);
  pages.set('/feed', ['application/rss+xml', '<rss><channel><title><![CDATA[<!DOCTYPE html> A & B]]></title></channel></rss>']);
  expect((await cli(check)).results).toMatchObject([{ id: 3, status: 'changed' }]);
  expect(await cli(check)).toEqual({ results: [] });
});

it('advances only the changed baseline and keeps errors visible through --changed-only', async () => {
  pages.set('/data', ['text/plain', '{"ok":true}']);
  await cli(['add', url + '/page']);
  await cli(['add', url + '/data', '--kind', 'json']);
  await cli(['check']);
  const before = snapshots();
  pages.set('/page', ['text/html', '<p>updated</p>']);
  pages.set('/data', res => res.writeHead(403).end());
  const httpError = { id: 2, url: url + '/data', status: 'error', error: { code: 'http', message: 'HTTP 403' } };
  const mixed = await cli(['check', '--changed-only'], 3);
  expect(mixed.results).toMatchObject([
    { id: 1, status: 'changed', diff: { preview: ['- red', '+ updated'] } },
    httpError,
  ]);
  const after = snapshots();
  expect(after).toMatchObject([{ target_id: 1, body: 'updated', hash: mixed.results[0].hash }, before[1]]);
  expect(after[0]?.hash).not.toBe(before[0]?.hash);
  expect(after[1]).toEqual(before[1]);

  // No further changes, but the 403 must still be visible and signal partial results.
  expect((await cli(['check', '--changed-only'], 3)).results).toMatchObject([httpError]);
  expect(snapshots()).toEqual(after);

  pages.set('/later', ['text/plain', 'later']);
  await cli(['add', url + '/later']);
  pages.set('/data', ['text/plain', '{"broken":']);
  expect((await cli(['check', '--changed-only'], 3)).results).toMatchObject([
    { id: 2, status: 'error', error: { code: 'invalid_json' } },
  ]);
  expect(snapshots()).toMatchObject([...after, { target_id: 3, body: 'later' }]);
  pages.set('/data', ['text/plain', '{"ok":false}']);
  expect((await cli(['check'])).results).toMatchObject([
    { status: 'unchanged' }, { status: 'changed' }, { status: 'unchanged' },
  ]);
});

it('returns every target error even when all fail and keeps the runtime failure envelope', async () => {
  pages.set('/reset', res => res.destroy());
  await cli(['add', url + '/reset']);
  await cli(['add', url + '/missing']);
  const report = await cli(['check', '--changed-only'], 1);
  expect(report.error.code).toBe('runtime');
  expect(report.data.results).toMatchObject([
    { id: 1, status: 'error', error: { code: 'fetch_failed', message: expect.stringContaining('fetch failed') } },
    { id: 2, status: 'error', error: { code: 'http', message: expect.stringContaining('503') } },
  ]);
  expect(snapshots()).toEqual([]);
});

it('times out a stalled response body without losing other results', async () => {
  pages.set('/slow', res => res.write('unfinished'));
  await cli(['add', url + '/slow']);
  await cli(['add', url + '/page']);
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const timer = vi.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => timeout(300));
  let stdout = '';
  try {
    const result = await tool.run(['check'], {
      home, startedAt: Date.now(), json: true, io: { stdout: text => { stdout += text; }, stderr: () => {} },
    });
    expect(timer).toHaveBeenCalledWith(10_000);
    expect(result.exitCode).toBe(3);
    expect(JSON.parse(stdout).data.results).toMatchObject([
      { id: 1, status: 'error', error: { code: 'timeout' } }, { id: 2, status: 'new' },
    ]);
    expect(snapshots()).toMatchObject([{ target_id: 2 }]);
  } finally {
    timer.mockRestore();
  }
});

it('overlaps up to four requests and reports results in target order', async () => {
  let active = 0;
  let peak = 0;
  for (let i = 0; i < 6; i++) {
    pages.set('/' + i, res => {
      peak = Math.max(peak, ++active);
      setTimeout(() => {
        active--;
        res.end(String(i));
      }, i === 0 ? 150 : 50);
    });
    await cli(['add', url + '/' + i]);
  }
  const { results } = await cli(['check']);
  expect(peak).toBeGreaterThan(1);
  expect(peak).toBeLessThanOrEqual(4);
  expect(results.map((r: { id: number }) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(snapshots().map(row => row.body)).toEqual(['0', '1', '2', '3', '4', '5']);
});

it('ignores changing HTML attributes and scripts, then shows a visible edit', async () => {
  const page = (n: number, version: string) => `<meta name="csrf-token" content="sample-${n}">
    <style>.a { order: ${n} }</style><script nonce="sample-${n}">load(${n})</script>
    <p id="row-${n}">Version <b>${version}</b></p>`;
  await cli(['add', url + '/page']);
  pages.set('/page', ['text/html', page(1, '1.0')]);
  await cli(['check']);
  const before = snapshots();
  pages.set('/page', ['text/html', page(2, '1.0')]);
  expect((await cli(['check'])).results).toMatchObject([{ status: 'unchanged' }]);
  expect(snapshots()).toEqual(before);
  pages.set('/page', ['text/html', page(3, '1.1')]);
  expect((await cli(['check'])).results).toMatchObject([{
    status: 'changed', diff: { removed_bytes: 1, added_bytes: 1, preview: ['- Version 1.0', '+ Version 1.1'] },
  }]);
});

it('compares the original UTF-8 bytes for plain text and JSON, including whitespace and a BOM', async () => {
  const plain = '<p>Test version 1.0</p>';
  const json = '{"v":1}';
  pages.set('/text', ['text/plain', plain]);
  pages.set('/json', ['application/json', json]);
  await cli(['add', url + '/text']);
  await cli(['add', url + '/json']);
  await cli(['check']);
  pages.set('/text', ['text/plain', plain.replace('1.0', '1.1')]);
  pages.set('/json', ['application/json', '\uFEFF' + json + ' ']);
  expect((await cli(['check'])).results).toMatchObject([
    { status: 'changed', diff: { offset_bytes: 18, removed_bytes: 1, added_bytes: 1 } },
    { status: 'changed', diff: { offset_bytes: 0, added_bytes: 11 } },
  ]);
  expect(snapshots()[1]?.body).toBe('\uFEFF' + json + ' ');
});

it('compares pre-upgrade HTML snapshots as text without reporting a migration as a change', async () => {
  fs.mkdirSync(path.join(home, 'watch'));
  const db = new DatabaseSync(path.join(home, 'watch', 'watch.db'));
  try {
    db.exec(`CREATE TABLE snapshots (
      target_id INTEGER PRIMARY KEY REFERENCES targets(id) ON DELETE CASCADE,
      fetched_at TEXT NOT NULL, hash TEXT NOT NULL, body TEXT NOT NULL
    )`);
    await cli(['add', url + '/page']);
    const raw = '<p id="old">red</p>';
    db.prepare('INSERT INTO snapshots (target_id, fetched_at, hash, body) VALUES (1, ?, ?, ?)')
      .run('2025-01-01', createHash('sha256').update(raw).digest('hex'), raw);
    expect((await cli(['check'])).results).toMatchObject([{ status: 'unchanged' }]);
    expect(snapshots()).toMatchObject([{ body: 'red' }]);
    // Older clients sharing this database still select the unqualified target kind.
    expect(db.prepare('SELECT kind FROM targets LEFT JOIN snapshots ON target_id = id').get()?.kind).toBe('auto');
  } finally {
    db.close();
  }
});

it('skips a concurrently removed target and still saves its neighbor', async () => {
  await cli(['add', url + '/removed']);
  await cli(['add', url + '/page']);
  pages.set('/removed', res => {
    const db = new DatabaseSync(path.join(home, 'watch', 'watch.db'));
    try {
      db.exec('DELETE FROM targets WHERE id = 1');
    } finally {
      db.close();
    }
    res.end('removed');
  });
  expect((await cli(['check'], 3)).results).toMatchObject([
    { id: 1, status: 'error', error: { code: 'concurrent_update' } }, { id: 2, status: 'new' },
  ]);
  expect(snapshots()).toMatchObject([{ target_id: 2 }]);
});

it('rolls the entire write transaction back on a database failure', async () => {
  await cli(['add', url + '/page']);
  await cli(['add', url + '/later']);
  pages.set('/later', ['text/plain', 'later']);
  const db = new DatabaseSync(path.join(home, 'watch', 'watch.db'));
  try {
    db.exec(`CREATE TRIGGER fail BEFORE INSERT ON snapshots WHEN NEW.target_id = 2
      BEGIN SELECT RAISE(ABORT, 'forced failure'); END`);
  } finally {
    db.close();
  }
  expect((await cli(['check'], 1)).error.message).toContain('database');
  expect(snapshots()).toEqual([]);
});

it('rejects malformed auto-detected RSS and reports a missing parser without replacing a snapshot', async () => {
  pages.set('/feed', ['application/rss+xml', '<rss version="2.0"><channel/></rss>']);
  await cli(['add', url + '/feed']);
  await cli(['check']);
  const before = snapshots();
  expect((await cli(['check'], 1, { PATH: '' })).error.hint).toContain('python3');
  pages.set('/feed', ['application/rss+xml', '<rss><channel><item></channel></rss>']);
  expect((await cli(['check'], 1)).error.message).toContain('RSS');
  pages.set('/feed', ['application/rss+xml', '<!DOCTYPE rss><rss><channel/></rss>']);
  expect((await cli(['check'], 1)).error.message).toContain('RSS');
  expect(snapshots()).toEqual(before);
});

it('waits for another process to finish initializing the database', async () => {
  fs.mkdirSync(path.join(home, 'watch'));
  const db = new DatabaseSync(path.join(home, 'watch', 'watch.db'));
  db.exec('BEGIN EXCLUSIVE');
  const release = delay(250).then(() => db.close());
  await Promise.all([cli(['add', url + '/page']), release]);
  expect((await cli(['list'])).targets).toHaveLength(1);
});

it('rejects invalid UTF-8 without silently replacing bytes in JSON', async () => {
  pages.set('/data', ['application/json', '{"s":"old"}']);
  await cli(['add', url + '/data']);
  await cli(['check']);
  const before = snapshots();
  pages.set('/data', ['application/json', Buffer.from([0x22, 0xff, 0x22])]);
  await cli(['check'], 1);
  expect(snapshots()).toEqual(before);
});

it('accepts exactly 5 MiB and cancels an unfinished chunked response one byte over', async () => {
  const limit = 5 * 1024 * 1024;
  const text = 'é'.repeat(limit / 2);
  pages.set('/page', ['text/html', text]);
  await cli(['add', url + '/page']);
  await cli(['check']);
  const before = snapshots();
  expect(before[0]?.body).toBe(text);

  const closed = Promise.withResolvers<boolean>();
  pages.set('/page', res => {
    const guard = setTimeout(() => res.end(), 2500);
    res.once('close', () => {
      clearTimeout(guard);
      closed.resolve(!res.writableEnded);
    });
    res.write(text);
    res.write('!');
  });
  expect((await cli(['check'], 1)).error.message).toContain('5 MiB');
  expect(await closed.promise).toBe(true);
  expect(snapshots()).toEqual(before);
});

it('rejects a gzip response whose decoded body exceeds 5 MiB despite a small Content-Length', async () => {
  await cli(['add', url + '/page']);
  await cli(['check']);
  const before = snapshots();
  const compressed = gzipSync(Buffer.alloc(5 * 1024 * 1024 + 1, 'x'));
  pages.set('/page', res => {
    res.writeHead(200, { 'Content-Encoding': 'gzip', 'Content-Length': compressed.length });
    res.end(compressed);
  });
  pages.set('/small', ['text/plain', 'small']);
  await cli(['add', url + '/small']);
  expect((await cli(['check', '--changed-only'], 3)).results).toMatchObject([
    { id: 1, status: 'error', error: { code: 'too_large', message: expect.stringContaining('5 MiB') } },
  ]);
  expect(snapshots()).toMatchObject([before[0], { target_id: 2, body: 'small' }]);
});

it.each([
  ['add', 'https://example.org/line\nbreak'],
  ['add', 'file:///tmp/page'],
  ['add', 'https://example.org', '--kind', 'pdf'],
  ['list', '--changed-only'],
  ['remove', '1x'],
  ['check', '--unknown'],
  ['unknown', '--help'],
  ['unknown'],
])('rejects invalid usage %s (#%#)', async (...args) => {
  expect((await cli(args, 2)).error.code).toBe('usage');
});
