import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { which } from '../packages/core/which';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-media-'));
const cli = path.join(root, 'clank.mjs');
let home: string;

beforeAll(() => {
  buildSync({ entryPoints: ['bin/clank.ts'], bundle: true, format: 'esm', platform: 'node', outfile: cli });
});
beforeEach(() => {
  home = fs.mkdtempSync(path.join(root, 'home-'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function run(args: string[], status = 0, search = process.env.PATH) {
  const result = spawnSync(process.execPath, [cli, 'media', ...args, '--json'], {
    cwd: home, encoding: 'utf8', env: { ...process.env, CLANKUTILS_HOME: home, PATH: search },
  });
  expect(result.status, result.stdout + result.stderr).toBe(status);
  const payload = JSON.parse(result.stdout);
  if (status === 0) {
    expect(payload).toMatchObject({ ok: true, tool: 'media', meta: { duration_ms: expect.any(Number) } });
    return payload.data;
  }
  expect(payload).toMatchObject({ ok: false, error: { message: expect.any(String), hint: expect.any(String) } });
  return payload.error;
}

function repeat(args: string[], count = 1): string[] {
  const hashes = (files: string[]) => files.map(file => createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  const { files } = run(args);
  expect(files).toHaveLength(count);
  const first = hashes(files);
  expect(run(args).files).toEqual(files);
  expect(hashes(files)).toEqual(first);
  expect(fs.readdirSync(path.join(home, 'cache/media'))).toEqual([]);
  return files;
}

function png(file: string) {
  const data = fs.readFileSync(file);
  expect(data.subarray(1, 4).toString()).toBe('PNG');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

function image(name: string, width: number, height: number, color?: number[]) {
  const file = path.join(home, name);
  const pixels = Buffer.alloc(width * height * 3);
  let seed = 1;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    pixels[i] = color?.[i % 3] ?? (seed >>> 24);
  }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), pixels]));
  return file;
}

it('advertises all six media commands and their JSON result', () => {
  const { usage } = run(['--help']);
  for (const word of ['webp', 'resize', 'pdf-png', 'sheet', 'keyframes', 'html-png', 'files']) {
    expect(usage).toContain(word);
  }
});

it('reports local input errors on stderr through the standalone alias', () => {
  const alias = path.join(home, 'clank-media');
  fs.symlinkSync(cli, alias);
  const result = spawnSync(process.execPath, [alias, 'sheet', 'missing.png'], {
    cwd: home, encoding: 'utf8', env: { ...process.env, CLANKUTILS_HOME: home },
  });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain('missing.png');
});

it.each([
  ['unknown'], ['resize', 'x'], ['resize', 'x', '--width', '0'], ['resize', 'x', '--width', '3', '--height', '-1'],
  ['sheet'], ['sheet', 'x', '--height', '2'], ['webp', 'x', '--target-kb', 'tiny'],
  ['keyframes', 'x', '--count', '1.5'], ['pdf-png', 'x', 'y'], ['html-png', 'x', '--out'],
])('rejects bad %s arguments before running a helper', (...args) => {
  expect(run(args, 2).code).toBe('usage');
});

it.each([
  ['resize', 'ffmpeg', '--width', '5'], ['pdf-png', 'pdftoppm'], ['html-png', 'weasyprint'],
])('names the missing helper for %s and suggests installation', (command, helper, ...args) => {
  const error = run([command, image('input', 1, 1), ...args], 1, '');
  expect(error.message).toContain(helper);
  expect(error.hint).toMatch(/install/i);
});

it.each([
  ['exit 17', '#!/bin/sh\nexit 17\n'],
  ['SIGTERM', '#!/bin/sh\nkill -TERM $$\n'],
  ['ENOENT', '#!/missing-test-interpreter\n'],
])('reports a failed helper without suggesting installation (%s)', (reason, script) => {
  fs.writeFileSync(path.join(home, 'ffmpeg'), script, { mode: 0o700 });
  const error = run(['resize', image('input.ppm', 1, 1), '--width', '5'], 1, home);
  expect(error.code).toBe('runtime');
  expect(error.hint).not.toMatch(/install/i);
  expect(error.hint).toContain('ffmpeg');
  expect(error.message).toContain('ffmpeg');
  expect(error.message).toContain(reason);
});

const ffmpeg = which('ffmpeg');
const poppler = which('pdftoppm');
const webp = ffmpeg && spawnSync(ffmpeg, ['-encoders'], { encoding: 'utf8' }).stdout?.includes('libwebp ');
const html = poppler && spawnSync('weasyprint', ['--help'], {
  encoding: 'utf8', env: { ...process.env, XDG_CACHE_HOME: root },
}).stdout?.includes('--allowed-protocols');

it.skipIf(!webp)('encodes WebP within the byte budget', () => {
  const input = image('noise.ppm', 96, 96);
  const files = repeat(['webp', input, '--target-kb', '4', '--out', 'out.webp']);
  const file = path.join(home, 'out.webp');
  expect(files).toEqual([file]);
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
  expect(bytes.length).toBeLessThanOrEqual(4096);
}, 30000);

it.skipIf(!webp)('reports an impossible budget without replacing an existing output', () => {
  const input = image('noise.ppm', 512, 512);
  const out = path.join(home, 'keep.webp');
  fs.writeFileSync(out, 'keep');
  expect(run(['webp', input, '--target-kb', '1', '--out', out], 3).code).toBe('target_unreachable');
  expect(fs.readFileSync(out, 'utf8')).toBe('keep');
  expect(fs.readdirSync(path.join(home, 'cache/media'))).toEqual([]);
}, 30000);

it.skipIf(!ffmpeg)('resizes exactly or preserves the aspect ratio when height is omitted', () => {
  const input = image('a b.ppm', 40, 20);
  const args = ['resize', input, '--width', '18'];
  expect(png(repeat(args)[0]!)).toEqual([18, 9]);
  expect(png(run([...args, '--height', '11', '--out', 'sub/out.png']).files[0])).toEqual([18, 11]);
});

it.skipIf(!ffmpeg)('keeps sheet tiles in input order', () => {
  const red = image('r.ppm', 16, 16, [255, 0, 0]);
  const blue = image('b.ppm', 32, 16, [0, 0, 255]);
  const file = repeat(['sheet', red, blue])[0]!;
  const pixels = execFileSync('ffmpeg', [
    '-v', 'error', '-i', file, '-vf', 'scale=2:1:flags=neighbor', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-',
  ]);
  expect([...pixels]).toEqual([255, 0, 0, 0, 0, 255]);
});

it.skipIf(!ffmpeg)('fails cleanly for invalid local media without publishing a partial file', () => {
  fs.writeFileSync(path.join(home, 'bad.jpg'), 'invalid');
  run(['resize', 'bad.jpg', '--width', '5', '--out', 'out.png'], 1);
  expect(fs.existsSync(path.join(home, 'out.png'))).toBe(false);
});

it.skipIf(!ffmpeg)('samples the requested frames even from a shorter clip', () => {
  const video = path.join(home, 'video.mkv');
  execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=32x24:rate=3:duration=1', '-c:v', 'ffv1', '-threads', '1', video,
  ]);
  const files = repeat(['keyframes', video, '--count', '5', '--out', 'frames'], 5);
  expect(fs.readdirSync(path.join(home, 'frames'))).toHaveLength(5);
  expect(new Set(files.map(file => fs.readFileSync(file).toString('base64'))).size).toBe(3);
  for (const file of files) expect(png(file)).toEqual([32, 24]);
});

it.skipIf(!poppler)('writes one PNG per PDF page in page order', () => {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 36] /Resources << >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 36 72] /Resources << >> >>',
  ];
  let pdf = '%PDF-1.4\n';
  let xref = 'xref\n0 5\n0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  fs.writeFileSync(path.join(home, 'two.pdf'), pdf + xref + `trailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n${pdf.length}\n%%EOF\n`);
  expect(repeat(['pdf-png', 'two.pdf', '--out', 'pages'], 2).map(png)).toEqual([[96, 48], [48, 96]]);
});

it.skipIf(!html)('renders a local HTML template with its page size', () => {
  fs.writeFileSync(path.join(home, 'template.html'), '<style>@page {size: 80px 40px; margin: 0}</style>Hi');
  expect(png(repeat(['html-png', 'template.html'])[0]!)).toEqual([80, 40]);
}, 30000);

it.skipIf(!webp)('recompresses WebP to a separate default output', () => {
  const input = image('source.ppm', 20, 20);
  const encode = (file: string) => run(['webp', file, '--target-kb', '4']).files[0];
  const first = encode(input);
  const original = fs.readFileSync(first);
  const second = encode(first);
  expect(fs.readFileSync(first)).toEqual(original);
  expect(second).not.toEqual(first);
  expect(fs.statSync(second).size).toBeGreaterThan(0);
}, 30000);

it.skipIf(!ffmpeg)('preserves an input when an output aliases it via a symlinked directory', () => {
  const input = image('source.ppm', 8, 8);
  const original = fs.readFileSync(input);
  fs.symlinkSync(home, path.join(home, 'alias'));
  run(['resize', input, '--width', '4', '--out', 'alias/source.ppm'], 1);
  expect(fs.readFileSync(input)).toEqual(original);
});

it.skipIf(!ffmpeg)('checks the whole frame sequence for destination conflicts before replacing files', () => {
  const input = image('input.ppm', 16, 16);
  const first = path.join(home, 'frames/frame-001.png');
  fs.mkdirSync(path.join(home, 'frames/frame-002.png'), { recursive: true });
  fs.writeFileSync(first, 'keep');
  run(['keyframes', input, '--count', '2', '--out', 'frames'], 1);
  expect(fs.readFileSync(first, 'utf8')).toBe('keep');
});
