// Run with Node 24+ after npm run build. Media needs FFmpeg with libwebp.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = join(import.meta.dirname, '..');
const tmp = mkdtempSync(resolve(os.tmpdir(), 'clank-bench-'));
const logs = join(tmp, 'logs');
const csv = join(tmp, 'bank.csv');
const browser = join(tmp, 'synthetic-browser');
const seeded = join(tmp, 'seeded');
const days = 1000;
const samples = new Map<string, number[]>();

function clank(home: string, ...args: string[]) {
  const options = { cwd: root, env: { ...process.env, CLANKUTILS_HOME: home } };
  const start = performance.now();
  const output = execFileSync(process.execPath, ['dist/clank.mjs', '--json', ...args], options);
  const ms = performance.now() - start;
  const { ok, data } = JSON.parse(output.toString());
  assert.equal(ok, true);
  return { ms, data };
}

function sample(home: string, ...args: string[]) {
  const { ms, data } = clank(home, ...args);
  const label = args.slice(0, args[0] === 'board' ? 3 : 2).join(' ');
  const times = samples.get(label) ?? [];
  times.push(ms);
  samples.set(label, times);
  return data;
}

function fixtures() {
  mkdirSync(logs);
  const rows = ['date,amount,description'];
  let bytes = 0;
  for (let day = 0; day < days; day++) {
    const date = new Date(Date.UTC(2023, 0, day + 1)).toISOString().slice(0, 10);
    const depot = ['Riverside', 'Harbor', 'South', 'Market'][day % 4];
    const stops = Array.from({ length: 50 }, (_, i) =>
      `- Stop ${i + 1}: order ${day * 50 + i}, delivered ${1 + (day + i) % 8} parcels to locker ${(day + 7 * i) % 100}.`);
    const note = `# ${date} at ${depot} depot\n\n${stops.join('\n')}\n`;
    writeFileSync(join(logs, `${date}.md`), note);
    bytes += Buffer.byteLength(note);
    rows.push(`${date},-${25 + day % 60}.50,${depot} depot fuel`);
  }
  writeFileSync(csv, rows.join('\n') + '\n');
  console.log(`${days} Markdown files (${bytes} bytes), ${days} CSV rows. Seeding local state...`);

  for (const item of ['Check fuel costs', 'Review routes', 'File receipts']) {
    clank(seeded, 'board', 'checklist', 'add', item);
  }
  clank(seeded, 'board', 'digest', 'write', 'Routes ready for review');
  for (let i = 0; i < 50; i++) {
    const name = `Courier ${i}`;
    clank(seeded, 'rolodex', 'person', 'add', name);
    clank(seeded, 'rolodex', 'like', 'add', name, i % 5 ? 'tea' : 'espresso');
  }
  for (let i = 0; i < 200; i++) {
    const status = i % 17 === 0 ? 'fail' : i % 3 ? 'ok' : 'nochange';
    clank(seeded, 'meter', 'record', `route-${i % 10}`, '--status', status);
  }
  for (const page of ['news', 'status', 'feed.xml']) {
    clank(seeded, 'watch', 'add', `https://example.invalid/${page}`);
  }

  // Synthetic expiry timestamps only: session, 2020, 2100 (Chromium microseconds).
  mkdirSync(join(browser, 'Default'), { recursive: true });
  const db = new DatabaseSync(join(browser, 'Default', 'Cookies'));
  try {
    db.exec('CREATE TABLE cookies (expires_utc INTEGER)');
    db.exec('INSERT INTO cookies VALUES (0), (13222310400000000), (15746918400000000)');
  } finally {
    db.close();
  }
}

try {
  const memory = Math.min(process.constrainedMemory() || Infinity, os.totalmem());
  const ffmpeg = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0];
  console.log(`${os.type()} ${os.release()} ${os.arch()}, ${os.cpus()[0]?.model}`);
  console.log(`${os.availableParallelism()} CPUs, ${(memory / 2 ** 30).toFixed(1)} GiB`);
  console.log(`Node ${process.version}, SQLite ${process.versions.sqlite}, ${ffmpeg}`);
  fixtures();
  for (let round = 1; round <= 5; round++) {
    // New databases for every build and import. Reuse the read-only fixtures.
    const home = join(tmp, `run-${round}`);
    assert.equal(sample(home, 'index', 'build', logs).indexed, days);
    assert.equal(sample(home, 'index', 'search', 'Riverside depot', '--limit', '10').hits.length, 10);
    assert.equal(sample(home, 'preflight', 'scan', logs).files, days);
    assert.equal(sample(home, 'books', 'import', 'csv', csv).transactions, days);
    assert.equal(sample(home, 'books', 'list').transactions.length, days);
    assert.equal(sample(seeded, 'board', 'status').open_items, 3);
    assert.equal(sample(seeded, 'board', 'checklist', 'list').items.length, 3);
    assert.equal(sample(seeded, 'board', 'digest', 'latest').digest.text, 'Routes ready for review');
    assert.equal(sample(seeded, 'rolodex', 'query', 'espresso').people.length, 10);
    assert.equal(sample(seeded, 'meter', 'report').routines.length, 10);
    assert.equal(sample(seeded, 'watch', 'list').targets.length, 3);
    assert.equal(sample(home, 'sessions', 'doctor', '--root', browser).readable_stores, 1);
    clank(home, 'eval', 'record', 'catalog', '--', process.execPath, 'dist/clank.mjs', 'list');
    assert.equal(sample(home, 'eval', 'run', 'catalog').ok, true);

    const webp = join(home, 'banner.webp');
    sample(home, 'media', 'webp', 'assets/clankutils-banner.png', '--target-kb', '100', '--out', webp);
    const size = statSync(webp).size;
    assert.ok(size > 0 && size <= 100 * 1024);
    const png = join(home, 'sheet.png');
    sample(home, 'media', 'resize', 'assets/brand/tool-sheet.png', '--width', '1280', '--out', png);
    assert.equal(readFileSync(png).readUInt32BE(16), 1280);
  }

  console.log('Command             Median (ms)    Samples (ms)');
  for (const [label, times] of samples) {
    const median = times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)]!;
    console.log(label.padEnd(20), median.toFixed(1).padStart(10), '  ', times.map(t => t.toFixed(1)).join('  '));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
