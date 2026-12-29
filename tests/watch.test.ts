import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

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
  if (exit === 0) {
    expect(payload).toMatchObject({ ok: true, tool: 'watch', meta: { duration_ms: expect.any(Number) } });
    return payload.data;
  }
  expect(payload).toMatchObject({ ok: false, error: { message: expect.any(String), hint: expect.any(String) } });
  return payload.error;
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
  expect(snapshots()).toMatchObject([{ target_id: 1, body: '<p>red</p>', hash: results[0].hash }]);
  expect((await cli(['check'])).results).toMatchObject([{ status: 'unchanged', hash: results[0].hash }]);
  pages.set('/page', ['text/html', '<p>blue</p>']);
  const changed = await cli(['check']);
  expect(changed.results).toMatchObject([{
    status: 'changed',
    diff: { offset_bytes: 3, removed_bytes: 3, added_bytes: 4 },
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

it('preserves every baseline through HTTP and JSON failures, then compares on retry', async () => {
  pages.set('/data', ['text/plain', '{"ok":true}']);
  await cli(['add', url + '/page']);
  await cli(['add', url + '/data', '--kind', 'json']);
  await cli(['check']);
  const before = snapshots();
  pages.set('/page', ['text/html', '<p>updated</p>']);
  pages.delete('/data');
  expect((await cli(['check'], 1)).message).toContain('503');
  expect(snapshots()).toEqual(before);
  pages.set('/data', ['text/plain', '{"broken":']);
  expect((await cli(['check', '--changed-only'], 1)).message).toContain('JSON');
  expect(snapshots()).toEqual(before);
  pages.set('/data', ['text/plain', '{"ok":true}']);
  expect((await cli(['check'])).results).toMatchObject([{ status: 'changed' }, { status: 'unchanged' }]);
});

it('rejects malformed auto-detected RSS and reports a missing parser without replacing a snapshot', async () => {
  pages.set('/feed', ['application/rss+xml', '<rss version="2.0"><channel/></rss>']);
  await cli(['add', url + '/feed']);
  await cli(['check']);
  const before = snapshots();
  expect((await cli(['check'], 1, { PATH: '' })).hint).toContain('python3');
  pages.set('/feed', ['application/rss+xml', '<rss><channel><item></channel></rss>']);
  expect((await cli(['check'], 1)).message).toContain('RSS');
  pages.set('/feed', ['application/rss+xml', '<!DOCTYPE rss><rss><channel/></rss>']);
  expect((await cli(['check'], 1)).message).toContain('RSS');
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
  expect((await cli(['check'], 1)).message).toContain('5 MiB');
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
  expect((await cli(['check', '--changed-only'], 1)).message).toContain('5 MiB');
  expect(snapshots()).toEqual(before);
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
  expect((await cli(args, 2)).code).toBe('usage');
});
