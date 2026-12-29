import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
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
  mkdirSync(dirname(file), { recursive: true });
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

it('ignores prose, variable references, type annotations and plain ten-digit integers', async () => {
  fixture('guide.md', 'Use a bearer token to authenticate.\nThe bearer token-based flow is optional.\n1234567890');
  fixture('auth.ts', [
    'const token = process.env.APP_TOKEN;',
    'const apiKey = getApiKey();',
    'const accessToken = otherToken;',
    'const token = getAuthorizationToken();',
    'const token = previousAccessToken;',
    'const apiKey = loadKeyV2();',
    'const token = API_TOKEN_2;',
    'type Auth = { token: string, api_key: string };',
    'const token = "short";',
    'const count = 2025550142;',
  ].join('\n'));
  expect(await json(0, 'scan', input)).toMatchObject({ files: 2, findings: [] });
});

function integrity(algorithm: string) {
  return algorithm + '-' + createHash(algorithm).update('sample artifact 1').digest('base64');
}

it('ignores SHA-256, SHA-384 and SHA-512 integrity digests including base64 slashes', async () => {
  const digests = ['sha256', 'sha384', 'sha512'].map(integrity);
  const file = fixture('package-lock.json', JSON.stringify({ integrity: digests.join(' ') }));
  expect(await json(0, 'scan', file)).toMatchObject({ files: 1, findings: [] });
});

it('ignores hyphenated header names with numbered segments', async () => {
  const file = fixture('headers.md', 'X-Switchboard-Signature-256\nX-HTTP-Request-Identifier-2026');
  expect((await json(0, 'scan', file)).findings).toEqual([]);
});

it('still checks lockfile lines for known tokens, assignments and PII alongside integrity values', async () => {
  const file = fixture('package-lock.json', JSON.stringify({
    integrity: integrity('sha512'), note: 'ghp_' + 'Z'.repeat(24), api_key: 'demo-' + '7x'.repeat(5),
    email: 'sample@example.test', phone: '202-555-0142',
  }));
  const { findings } = await json(3, 'scan', file);
  expect(findings.map(({ rule }: { rule: string }) => rule).sort()).toEqual(['api-key', 'email', 'phone', 'token']);
});

it('keeps opaque tokens beside integrity values and behind a misleading digest prefix', async () => {
  const parts = ['P7uGa1qX', '4bV9E2mT', '6sJ3hL8y', 'C5zR0kWd'];
  const file = fixture('notes.md', [
    integrity('sha512') + ' ' + parts.join('-'),
    'sha256-' + parts.join(''),
    'X-Switchboard-Signature-256: ' + parts.join(''),
  ].join('\n'));
  expect((await json(3, 'scan', file)).findings).toMatchObject([
    { rule: 'token', line: 1 }, { rule: 'token', line: 2 }, { rule: 'token', line: 3 },
  ]);
});

it('finds planted values in docs and source without printing them', async () => {
  const opaque = ['P7uGa1qX', '4bV9E2mT', '6sJ3hL8y', 'C5zR0kWd'].join('');
  const known = 'ghp_' + 'Z'.repeat(24);
  const assigned = 'demo-' + '7x'.repeat(5);
  const letters = ['PzuGaxqX', 'wbVoElmT', 'tsJphLgy', 'CizROkWd'].join('');
  fixture('guide.md', ['Use a bearer token.', opaque, known, 'Bearer ' + assigned, letters].join('\n'));
  fixture('auth.ts', [
    'const token = "' + assigned + '";',
    'const api_key = "' + assigned + '";',
    'const client_secret = "' + assigned + '";',
  ].join('\n'));
  const data = await json(3, 'scan', input);
  const rules = (name: string) => data.findings
    .filter(({ file }: { file: string }) => file === join(input, name))
    .map(({ line, rule }: { line: number; rule: string }) => [line, rule]);
  expect(rules('guide.md')).toEqual([[2, 'token'], [3, 'token'], [4, 'token'], [5, 'token']]);
  expect(rules('auth.ts')).toEqual([[1, 'token'], [2, 'api-key'], [3, 'token']]);
  for (const value of [opaque, known, assigned, letters]) expect(JSON.stringify(data).includes(value)).toBe(false);
});

it('keeps email, formatted phone and international phone findings', async () => {
  const file = fixture('contact.txt', 'sample@example.test\n202-555-0142\n(202) 555-0142\n+12025550142\n1 2025550142');
  expect((await json(3, 'scan', file)).findings).toMatchObject([
    { rule: 'email', line: 1 }, { rule: 'phone', line: 2 },
    { rule: 'phone', line: 3 }, { rule: 'phone', line: 4 }, { rule: 'phone', line: 5 },
  ]);
});

function plant(name: string, text = 'AKIA' + 'X'.repeat(16)) {
  return fixture(name, text);
}

async function scan(path: string) {
  const { findings } = await json(3, 'scan', path);
  return findings.map(({ file }: { file: string }) => relative(input, file)).sort();
}

it('skips build output and ignored files while checking docs and source', async () => {
  plant('.gitignore', '# local files\n/cache/\n*.log\n.env*\n**/generated/*.ts\n');
  for (const name of ['cache/item', 'src/debug.log', 'src/.hidden.log', '.env.local',
    'src/generated/output.ts', 'dist/app.js', 'src/build/app.js', 'coverage/index.html',
    'node_modules/lib/index.js', 'docs/guide.md', 'src/main.ts']) plant(name);
  expect(await scan(input)).toEqual(['docs/guide.md', 'src/main.ts']);
  expect(await scan(join(input, '.env.local'))).toEqual(['.env.local']);
});

it('applies nested rules and exceptions in order, without following ignore symlinks', async () => {
  plant('.gitignore', '/cache/\n*.tmp\n!publish.tmp\n');
  plant('docs/.gitignore', '!keep.tmp\npublish.tmp\n');
  symlinkSync(plant('src/rules', '*.ts\n'), join(input, 'src/.gitignore'));
  for (const name of ['docs/cache/page.md', 'publish.tmp', 'docs/keep.tmp', 'docs/publish.tmp',
    'src/keep.tmp', 'src/main.ts']) plant(name);
  expect(await scan(input)).toEqual(['docs/cache/page.md', 'docs/keep.tmp', 'publish.tmp', 'src/main.ts']);
});

it('inherits repository rules when scanning a subdirectory', async () => {
  plant('.git', '');
  plant('.gitignore', '/docs/private.md\n\\#local\n\\!local\n');
  for (const name of ['docs/private.md', 'docs/guide.md', 'docs/#local', 'docs/!local']) plant(name);
  expect(await scan(join(input, 'docs'))).toEqual(['docs/guide.md']);
});

it('checks style and a whole multi-line X draft', async () => {
  const file = fixture('post.md', 'a\u2014b \n' + 'c'.repeat(276));
  expect((await json(3, 'lint', file)).findings).toMatchObject([
    { rule: 'em-dash', line: 1 }, { rule: 'trailing-space', line: 1 }, { rule: 'x-length' },
  ]);
});

it('reports 150 CJK characters as 300 weighted characters', async () => {
  const file = fixture('cjk.x.md', '\u6f22'.repeat(150));
  expect((await json(3, 'lint', file)).findings).toMatchObject([
    { rule: 'x-length', message: expect.stringContaining('300') },
  ]);
});

it('allows 280 weighted characters plus the file newline and longer non-draft prose', async () => {
  fixture('draft.txt', '🍊'.repeat(140) + '\r\n');
  fixture('post.txt', 'a'.repeat(279) + 'e\u0301');
  fixture('family.x.txt', 'a'.repeat(278) + '👨‍👩‍👧‍👦');
  fixture('cjk.x.md', '\u6f22'.repeat(140));
  fixture('article.md', 'A'.repeat(281));
  expect(await json(0, 'lint', input)).toMatchObject({ files: 5, findings: [] });
});

it('uses the inclusive twitter-text single-weight boundaries', async () => {
  const prefix = 'a'.repeat(279);
  const single = [0x10ff, 0x2000, 0x200d, 0x2010, 0x201f, 0x2032, 0x2037];
  const double = [0x1100, 0x1fff, 0x200e, 0x200f, 0x2020, 0x2031, 0x2038];
  for (const point of [...single, ...double]) fixture(point + '.x.md', prefix + String.fromCodePoint(point));
  const data = await json(3, 'lint', input);
  expect(data.findings.map(({ file }: { file: string }) => file).sort())
    .toEqual(double.map(point => join(input, point + '.x.md')).sort());
});

it('counts short and long URLs as 23 each, leaving sentence punctuation in the draft', async () => {
  const draft = 'a'.repeat(232) + ' http://x.co https://example.com/' + 'b'.repeat(90);
  const file = fixture('post.md', draft);
  expect((await json(0, 'lint', file)).findings).toEqual([]);
  fixture('post.md', draft + '.');
  expect((await json(3, 'lint', file)).findings).toMatchObject([
    { rule: 'x-length', message: expect.stringContaining('281') },
  ]);
  fixture('post.md', draft + '\u3002');
  expect((await json(3, 'lint', file)).findings).toMatchObject([
    { rule: 'x-length', message: expect.stringContaining('282') },
  ]);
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

it.each(['links', 'all'])('signals unchecked links even without any 404s in %s', async command => {
  // Fetch rejects the reserved port before sending a request.
  const file = fixture('links.md', 'http://127.0.0.1:1/one\nhttp://127.0.0.1:1/two');
  const data = await json(3, command, file);
  expect(data.links).toMatchObject([{ status: null }, { status: null }]);
  expect(data.findings).toMatchObject([
    { check: 'links', rule: 'unchecked', line: 1 }, { check: 'links', rule: 'unchecked', line: 2 },
  ]);
  const human = await run(command, file);
  expect(human.status).toBe(3);
  expect(human.stdout).toContain('unchecked');
});

it('keeps links containing credentials out of requests and reports', async () => {
  const { base, requests } = await site();
  const file = fixture('links.md', base + '/ok?token=synthetic-only\n' + base.replace('//', '//demo:synthetic-only@'));
  const data = await json(3, 'links', file);
  expect(requests).toEqual([]);
  expect(JSON.stringify(data)).not.toContain('synthetic-only');
  expect(data.findings).toHaveLength(2);
});

it('keeps short credential fields and possible phone numbers out of URLs, but allows public slugs', async () => {
  const { base, requests } = await site();
  const path = '/docs/how-to-build-an-extension-v2';
  const file = fixture('links.md', [base + '/?accessToken=x', base + '/phone/2025550142', base + path].join('\n'));
  const data = await json(3, 'links', file);
  expect(requests).toEqual([path]);
  expect(data.links).toMatchObject([
    { url: '[redacted]', status: null }, { url: '[redacted]', status: null }, { url: base + path, status: 404 },
  ]);
});

it('runs all four checks recursively even after detecting a problem', async () => {
  const { base } = await site();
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
