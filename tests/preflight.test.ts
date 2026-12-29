import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

const root = mkdtempSync(join(tmpdir(), 'clank-preflight-'));
const cli = join(root, 'clank.mjs');
let home: string;
let input: string;

beforeAll(async () => {
  await build({ entryPoints: ['bin/clank.ts'], bundle: true, platform: 'node', format: 'esm', outfile: cli });
});

beforeEach(() => {
  home = mkdtempSync(join(root, 'home-'));
  input = join(home, 'files');
  mkdirSync(input);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

function fixture(name: string, text: string | Buffer) {
  const file = join(input, name);
  writeFileSync(file, text);
  return file;
}

function run(...args: string[]) {
  return new Promise<{ status: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(process.execPath, [cli, 'preflight', ...args], {
      env: { ...process.env, CLANKUTILS_HOME: home },
    }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') return reject(error);
      resolve({ status: Number(error?.code ?? 0), stdout, stderr });
    });
  });
}

async function json(status: number, ...args: string[]) {
  const result = await run(...args, '--json');
  expect(result.status).toBe(status);
  expect(result.stderr).toBe('');
  const payload = JSON.parse(result.stdout);
  if (status === 0 || status === 3) {
    expect(payload).toMatchObject({ ok: true, tool: 'preflight', meta: { duration_ms: expect.any(Number) } });
    return payload.data;
  }
  expect(payload).toMatchObject({
    ok: false, error: { code: status === 2 ? 'usage' : 'runtime', message: expect.any(String), hint: expect.any(String) },
  });
  return payload.error;
}

it('describes commands and the report in JSON help', async () => {
  const { usage } = await json(0, '--help');
  for (const word of ['scan', 'links', 'lint', 'images', 'all', 'findings']) expect(usage).toContain(word);
});

it.each([[], ['scan'], ['other', '.'], ['all', '.', 'extra'], ['lint', '--bogus']])(
  'rejects invalid usage %#', async (...args) => { await json(2, ...args); },
);

it('reports a missing path as a runtime error', async () => {
  await json(1, 'all', join(input, 'missing'));
});

it('reports types and line numbers without printing matched values', async () => {
  const key = 'AKIA' + 'X'.repeat(16);
  const email = 'sample@example.test';
  const file = fixture('draft.md', [key, email, '+1 (202) 555-0142', '-----BEGIN RSA PRIVATE KEY-----',
    'api_key = "fixture-only"', 'Authorization: Bearer synthetic-only'].join('\n'));
  const data = await json(3, 'scan', file);
  expect(data.findings).toMatchObject([
    { rule: 'aws-key', line: 1 }, { rule: 'email', line: 2 }, { rule: 'phone', line: 3 },
    { rule: 'private-key', line: 4 }, { rule: 'api-key', line: 5 }, { rule: 'token', line: 6 },
  ]);
  const human = await run('scan', file);
  expect(human.status).toBe(3);
  expect(human.stdout).toContain('email');
  for (const value of [key, email, '555-0142', 'fixture-only', 'synthetic-only']) {
    expect(JSON.stringify(data) + human.stdout + human.stderr).not.toContain(value);
  }
});

it('checks style and a whole multi-line X draft', async () => {
  const file = fixture('post.md', 'a\u2014b \n' + 'c'.repeat(276));
  expect((await json(3, 'lint', file)).findings).toMatchObject([
    { rule: 'em-dash', line: 1 }, { rule: 'trailing-space', line: 1 }, { rule: 'x-length' },
  ]);
});

it('allows 280 Unicode code points plus the file newline and longer non-draft prose', async () => {
  fixture('draft.txt', '🍊'.repeat(280) + '\r\n');
  fixture('article.md', 'A'.repeat(281));
  expect(await json(0, 'lint', input)).toMatchObject({ files: 2, findings: [] });
});

let server: ReturnType<typeof createServer> | undefined;
afterEach(() => { server?.close(); });

async function site() {
  const requests: string[] = [];
  let active = 0;
  let peak = 0;
  server = createServer((req, res) => {
    requests.push(req.url!);
    peak = Math.max(peak, ++active);
    setTimeout(() => {
      active--;
      res.writeHead(req.url?.split('?')[0] === '/ok' ? 200 : 404).end();
    }, 50);
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing fixture address');
  return { base: 'http://127.0.0.1:' + address.port, requests, peak: () => peak };
}

it('checks Markdown and plain links in parallel and reports both statuses', async () => {
  const { base, peak } = await site();
  const file = fixture('notes.md', '[one](' + base + '/ok)\nSee ' + base + '/missing.');
  const data = await json(3, 'links', file);
  expect(data.links).toMatchObject([
    { url: base + '/ok', status: 200, line: 1 }, { url: base + '/missing', status: 404, line: 2 },
  ]);
  expect(peak()).toBe(2);
  expect(data.findings).toMatchObject([{ check: 'links', rule: 'http-404', line: 2 }]);
});

it('keeps links containing credentials out of requests and reports', async () => {
  const { base, requests } = await site();
  const file = fixture('links.md', base + '/ok?token=synthetic-only\n' + base.replace('//', '//demo:synthetic-only@'));
  const data = await json(3, 'links', file);
  expect(requests).toEqual([]);
  expect(JSON.stringify(data)).not.toContain('synthetic-only');
  expect(data.findings).toHaveLength(2);
});

it('runs all four checks recursively even after detecting a problem', async () => {
  const { base } = await site();
  mkdirSync(join(input, 'nested'));
  fixture('nested/post.txt', 'sample@example.test\u2014\n' + base + '/missing');
  fixture('wide.gif', Buffer.from('47494638396101100100000000', 'hex'));
  const data = await json(3, 'all', input);
  expect(data.files).toBe(2);
  expect(data.findings.map((finding: { check: string }) => finding.check).sort())
    .toEqual(['images', 'links', 'lint', 'scan']);
});

it('accepts clean inputs, skips binary text and avoids symlink loops', async () => {
  const { base } = await site();
  fixture('post.txt', 'Read ' + base + '/ok\n');
  fixture('file.bin', '\0sample@example.test');
  symlinkSync(input, join(input, 'loop'));
  expect(await json(0, 'all', input)).toMatchObject({
    command: 'all', files: 1, findings: [], links: [{ status: 200 }],
  });
});

it('flushes a large report before exiting with findings', async () => {
  const file = fixture('list.txt', 'sample@example.test\n'.repeat(3000));
  expect((await json(3, 'scan', file)).findings).toHaveLength(3000);
});

it('applies the draft limit even if its path needs redaction', async () => {
  const file = fixture('post-sample@example.test.txt', 'x'.repeat(281));
  expect((await json(3, 'lint', file)).findings).toMatchObject([{ rule: 'x-length', file: '[redacted]' }]);
});

it('allows ordinary query keys but omits queries in output', async () => {
  const { base, requests } = await site();
  const file = fixture('notes.md', base + '/ok?author=somebody&keywords=example');
  const data = await json(0, 'links', file);
  expect(requests).toEqual(['/ok?author=somebody&keywords=example']);
  expect(data.links).toMatchObject([{ url: base + '/ok', status: 200 }]);
});

it('preserves balanced parentheses in Markdown link destinations', async () => {
  const { base, requests } = await site();
  const file = fixture('notes.md', '[topic](' + base + '/topic_(one))');
  await json(3, 'links', file);
  expect(requests).toEqual(['/topic_(one)']);
});

it('does not request or echo decoded credential fields', async () => {
  const { base, requests } = await site();
  const file = fixture('links.md', [base + '/password=synthetic-only', base + '/cookie%3Dsynthetic-only',
    base + '/?session_id=synthetic-only', base + '/token/synthetic-only'].join('\n'));
  const data = await json(3, 'links', file);
  expect(requests).toEqual([]);
  expect(JSON.stringify(data)).not.toContain('synthetic-only');
  expect(data.findings).toHaveLength(4);
});

it('hides a sensitive filename and skips URLs used as credential values', async () => {
  const { base, requests } = await site();
  const file = fixture('password=synthetic-only.md', 'Cookie: id=' + base + '/synthetic-only\napi_key=' + base + '/ok');
  const data = await json(3, 'all', file);
  expect(requests).toEqual([]);
  expect(JSON.stringify(data)).not.toContain('synthetic-only');
});

// Synthetic headers only. The PNG is 4096 px on each side.
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200001000000010000802000000', 'hex');

it('accepts the exact pixel and byte limits', async () => {
  const file = fixture('cover.PNG', png);
  truncateSync(file, 5_000_000);
  expect(await json(0, 'images', file)).toMatchObject({ files: 1, findings: [] });
});

it('flags one byte over 5000 KB', async () => {
  const file = fixture('cover.png', png);
  truncateSync(file, 5_000_001);
  expect((await json(3, 'images', file)).findings).toMatchObject([{ rule: 'image-size' }]);
});

it.each([
  ['wide.png', '89504e470d0a1a0a0000000d4948445200001001000000010802000000'],
  ['tall.gif', '47494638396101000110000000'],
  ['progressive.jpeg', 'ffd8ffe100040000ffc2000b081001000101011100'],
  ['extended.webp', '524946461600000057454250565038580a00000000000000001000000000'],
  ['lossless.webp', '5249464612000000574542505650384c050000002f0010000000'],
  ['lossy.webp', '524946461600000057454250565038200a0000001000009d012a01100100'],
])('flags a 4097 px side in %s', async (name, header) => {
  const file = fixture(name, Buffer.from(header, 'hex'));
  expect((await json(3, 'images', file)).findings).toMatchObject([{ rule: 'image-dimensions' }]);
});

it('signals an unreadable header without a runtime error', async () => {
  const file = fixture('cut.jpg', Buffer.from('ffd8ffe1ffff', 'hex'));
  expect((await json(3, 'images', file)).findings).toMatchObject([{ rule: 'image-header' }]);
});
