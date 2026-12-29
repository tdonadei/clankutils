import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { buildSync } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-index-'));
const cli = path.join(temp, 'clank.mjs');
const root = path.join(temp, 'workspace');
const home = path.join(temp, 'home');
const hasPdf = spawnSync('pdftotext', ['-v']).status === 0;

beforeAll(() => {
  buildSync({ entryPoints: ['bin/clank.ts'], outfile: cli, bundle: true, platform: 'node', format: 'esm' });
});
beforeEach(() => fs.mkdirSync(root));
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
});
afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

function run(args: string[], searchPath = process.env.PATH) {
  return spawnSync(process.execPath, [cli, 'index', ...args], {
    cwd: root, encoding: 'utf8', env: { CLANKUTILS_HOME: home, PATH: searchPath },
  });
}

function json(args: string[], searchPath?: string) {
  const result = run([...args, '--json'], searchPath);
  expect(result.status, result.stdout + result.stderr).toBe(0);
  const payload = JSON.parse(result.stdout);
  expect(payload).toMatchObject({ ok: true, tool: 'index', meta: { duration_ms: expect.any(Number) } });
  return payload.data;
}

// A single ASCII page, including byte offsets for the PDF cross-reference table.
function writePdf() {
  const content = 'BT /F1 12 Tf 40 120 Td (Quartz lantern) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 240] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((body, i) => {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  pdf += `${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
  const file = path.join(root, 'paper copy.pdf');
  fs.writeFileSync(file, pdf);
  return file;
}

describe('clank index', () => {
  it('ranks Markdown, nested source and text by body and locates the first match', () => {
    fs.mkdirSync(path.join(root, 'src'));
    fs.writeFileSync(path.join(root, 'notes.md'), '# Notes\r\n\r\nCafé café café');
    fs.writeFileSync(path.join(root, 'src', 'test.ts'), '// comment\nconst cafe = true');
    fs.writeFileSync(path.join(root, 'long.txt'), 'padding '.repeat(80) + '\nA cafe at the end.');
    fs.writeFileSync(path.join(root, 'cafe.txt'), 'Only in the path');
    expect(json(['build'])).toMatchObject({ root, indexed: 4, skipped: [] });
    expect(fs.existsSync(path.join(home, 'index', 'index.db'))).toBe(true);
    expect(json(['status'])).toMatchObject({ documents: 4 });
    const { hits } = json(['search', 'cafe']);
    expect(hits).toMatchObject([
      { path: path.join(root, 'notes.md'), line: 3, rank: expect.any(Number), snippet: expect.stringContaining('Café') },
      { path: path.join(root, 'src', 'test.ts'), line: 2, snippet: expect.stringContaining('const cafe') },
      { path: path.join(root, 'long.txt'), line: 2, snippet: expect.stringContaining('A cafe') },
    ]);
    expect(hits[0].rank).toBeLessThan(hits[1].rank);
    expect(hits[1].rank).toBeLessThan(hits[2].rank);
    expect(hits[2].snippet.length).toBeLessThan(300);
    expect(run(['search', 'cafe']).stdout).toContain('notes.md:3');
  });

  it('replaces changes and drops deletions only under the rebuilt root', () => {
    const sub = path.join(root, 'part');
    fs.mkdirSync(sub);
    fs.writeFileSync(path.join(root, 'other.md'), 'outside');
    fs.writeFileSync(path.join(sub, 'one.txt'), 'before');
    fs.writeFileSync(path.join(sub, 'two.txt'), 'removed');
    json(['build', root]);
    fs.writeFileSync(path.join(sub, 'one.txt'), 'after');
    fs.unlinkSync(path.join(sub, 'two.txt'));
    expect(json(['build', sub]).indexed).toBe(1);
    expect(json(['search', 'before']).hits).toEqual([]);
    expect(json(['search', 'removed']).hits).toEqual([]);
    expect(json(['search', 'after']).hits).toHaveLength(1);
    expect(json(['search', 'outside']).hits).toHaveLength(1);
    expect(json(['status']).documents).toBe(2);
  });

  it('matches literal punctuation and phrases across lines without parsing FTS operators', () => {
    fs.writeFileSync(path.join(root, 'guide.md'), 'Overview\nUnit-test\n"setup"\n');
    json(['build']);
    expect(json(['search', 'unit-test "setup"']).hits).toMatchObject([
      { line: 2, snippet: expect.stringContaining('setup') },
    ]);
  });

  it('boosts matching filenames and paths before limiting a subprocess search', () => {
    const files = ['ctypes/util.py', 'idlelib/pyshell.py', 'asyncio/transports.py', 'test_Subprocess/examples.py'];
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(root, file)));
      fs.writeFileSync(path.join(root, file), 'import subprocess\n'.repeat(10));
    }
    const module = path.join(root, 'subprocess.py');
    fs.writeFileSync(module, '# module\nsubprocess\n' + 'padding '.repeat(1000));
    for (let i = 0; i < 38; i++) fs.writeFileSync(path.join(root, `client${i}.py`), 'import subprocess');
    json(['build']);
    const { hits } = json(['search', 'subprocess']);
    expect.soft(hits).toHaveLength(20);
    expect(hits[0]).toMatchObject({ path: module, line: 2, snippet: expect.stringContaining('subprocess') });
    expect(hits[1].path).toBe(path.join(root, 'test_Subprocess/examples.py'));
    expect(hits[0].rank).toBeLessThan(hits[1].rank);
    expect(hits[1].rank).toBeLessThan(hits[2].rank);
    expect(json(['search', 'subprocess', '--limit', '3']).hits).toEqual(hits.slice(0, 3));
    expect(run(['search', 'subprocess', '--limit', '1']).stdout.trim()).toMatch(/subprocess\.py:2:/);
  });

  it('keeps a large piped JSON response complete', () => {
    for (let i = 0; i < 1600; i++) {
      fs.writeFileSync(path.join(root, `${i}.txt`), 'marble ' + 'm'.repeat(170));
    }
    json(['build']);
    expect(json(['search', 'marble', '--limit', '1600']).hits).toHaveLength(1600);
  });

  it('waits for a concurrent writer during initial WAL setup', async () => {
    const dir = path.join(home, 'index');
    fs.mkdirSync(dir, { recursive: true });
    const writer = new DatabaseSync(path.join(dir, 'index.db'));
    writer.exec('BEGIN IMMEDIATE');
    const release = setTimeout(() => writer.exec('ROLLBACK'), 250);
    try {
      const { stdout } = await promisify(execFile)(process.execPath, [cli, 'index', 'build', '--json'], {
        cwd: root, env: { CLANKUTILS_HOME: home },
      });
      expect(JSON.parse(stdout)).toMatchObject({ ok: true, data: { indexed: 0 } });
    } finally {
      clearTimeout(release);
      writer.close();
    }
  });

  it('ignores symbolic links, binary data and toolkit state', () => {
    fs.mkdirSync(home);
    fs.writeFileSync(path.join(home, 'internal.txt'), 'unlisted');
    fs.writeFileSync(path.join(root, 'binary.txt'), 'unlisted\0binary');
    fs.symlinkSync(path.join(home, 'internal.txt'), path.join(root, 'linked.md'));
    fs.symlinkSync(root, path.join(root, 'loop'));
    json(['build', temp]);
    expect(json(['search', 'unlisted']).hits).toEqual([]);
  });

  it('reports a missing pdftotext with a hint and still indexes text', () => {
    const file = writePdf();
    fs.writeFileSync(path.join(root, 'other.txt'), 'cobalt');
    expect(json(['build'], '')).toMatchObject({
      indexed: 1, skipped_count: 1,
      skipped: [{ path: file, reason: expect.stringContaining('pdftotext'), hint: expect.stringMatching(/install/i) }],
    });
    expect(json(['search', 'cobalt']).hits).toHaveLength(1);
    expect(run(['build'], '').stdout).toContain('pdftotext');
  });

  it('keeps only surviving PDF text and warns when rebuilding without pdftotext', () => {
    const file = writePdf();
    const deleted = path.join(root, 'deleted.pdf');
    fs.copyFileSync(file, deleted);
    fs.writeFileSync(path.join(temp, 'pdftotext'), '#!/bin/sh\necho Quartz lantern\n', { mode: 0o755 });
    expect(json(['build'], temp).indexed).toBe(2);
    fs.unlinkSync(deleted);
    fs.writeFileSync(path.join(root, 'notes.txt'), 'updated');
    const rebuild = json(['build'], '');
    expect(json(['search', 'quartz']).hits).toMatchObject([{ path: file, snippet: 'Quartz lantern' }]);
    expect(json(['status']).documents).toBe(2);
    expect(rebuild).toMatchObject({
      indexed: 1, skipped_count: 1,
      skipped: [{ path: file, reason: expect.stringMatching(/pdftotext.*kept/i), hint: expect.stringMatching(/install/i) }],
    });
    const human = run(['build'], '').stdout;
    expect(human).toMatch(/skipped 1/i);
    expect(human).toMatch(/pdftotext.*kept/i);
    expect(json(['search', 'updated']).hits).toHaveLength(1);
  });

  it.skipIf(!hasPdf)('searches text extracted by pdftotext', () => {
    const file = writePdf();
    expect(json(['build'])).toMatchObject({ indexed: 1, skipped: [] });
    expect(json(['search', 'quartz']).hits).toMatchObject([
      { path: file, line: 1, snippet: expect.stringContaining('Quartz lantern') },
    ]);
  });

  it.skipIf(!hasPdf)('reports a failed PDF extraction and keeps other results', () => {
    const broken = path.join(root, 'invalid.pdf');
    fs.writeFileSync(broken, 'invalid document');
    fs.writeFileSync(path.join(root, 'notes.md'), 'readable');
    expect(json(['build'])).toMatchObject({
      indexed: 1,
      skipped: [{ path: broken, reason: expect.stringContaining('pdftotext'), hint: expect.any(String) }],
    });
    expect(json(['search', 'readable']).hits).toHaveLength(1);
  });

  it('returns an IO error for a bad root and leaves the previous index intact', () => {
    fs.writeFileSync(path.join(root, 'a.md'), 'preserved');
    json(['build']);
    const result = run(['build', 'a.md', '--json']);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: 'runtime', hint: expect.any(String) } });
    expect(json(['search', 'preserved']).hits).toHaveLength(1);
  });

  it('rejects bad arguments and shows help via JSON', () => {
    for (const args of [
      ['nope'], ['build', '--all'], ['search'], ['search', ' '], ['status', 'extra'],
      ['status', '--limit', '1'], ['search', 'term', '--limit'],
      ...['0', '-1', '1.5', '2e2', '9007199254740992'].map(n => ['search', 'term', '--limit', n]),
    ]) {
      const result = run([...args, '--json']);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: 'usage' } });
    }
    expect(json(['--help']).usage).toContain('clank index search');
    expect(json(['--help']).usage).toContain('--limit');
  });
});
