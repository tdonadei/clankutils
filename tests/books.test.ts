import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { buildSync } from 'esbuild';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

// The verify script runs Vitest before it builds dist.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-books-'));
const cli = path.join(root, 'clank.mjs');
let home: string;

beforeAll(() => {
  buildSync({ entryPoints: ['bin/clank.ts'], bundle: true, format: 'esm', platform: 'node', outfile: cli });
});

beforeEach(() => {
  home = fs.mkdtempSync(path.join(root, 'home-'));
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function fixture(name: string, content: string | Buffer) {
  const file = path.join(home, name);
  fs.writeFileSync(file, content);
  return file;
}

function run(args: string[], status = 0, env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync(process.execPath, [cli, 'books', ...args, '--json'], {
    env: { ...process.env, CLANKUTILS_HOME: home, ...env },
    encoding: 'utf8',
  });
  expect(result.status, result.stdout + result.stderr).toBe(status);
  const json = JSON.parse(result.stdout);
  if (status === 0) {
    expect(json).toMatchObject({ ok: true, tool: 'books', meta: { duration_ms: expect.any(Number) } });
  } else {
    expect(json).toMatchObject({
      ok: false,
      error: { code: expect.any(String), message: expect.any(String), hint: expect.any(String) },
    });
  }
  return json;
}

it('documents commands and payloads, including through clank-books', () => {
  const alias = path.join(root, 'clank-books');
  fs.symlinkSync(cli, alias);
  const { usage } = run(['--help']).data;
  for (const word of ['import csv', 'import pdf', 'import receipt', '--allow-overlap', 'skipped',
    'list', '--limit', '--month', 'report', 'receipt_coverage']) {
    expect(usage).toContain(word);
  }
  const help = spawnSync(process.execPath, [alias, '-h'], { encoding: 'utf8', env: { CLANKUTILS_HOME: home } });
  expect(help.status).toBe(0);
  expect(help.stdout).toBe(usage);
  expect(fs.existsSync(path.join(home, 'books'))).toBe(false);
});

it('rejects unknown flags, invalid months and missing or extra arguments', () => {
  for (const args of [[], ['list', 'extra'], ['list', '--unknown'], ['report', '--month'],
    ['import', 'receipt', 'x', '--allow-overlap'], ['import', 'pdf', 'x', '--allow-overlap', '--allow-overlap'],
    ['report', '--month', '2025-13'], ['import', 'ofx', 'x'], ['import', 'csv'], ['import', 'csv', '--bad']]) {
    expect(run(args, 2).error.code).toBe('usage');
  }
  run(['import', 'csv', path.join(home, 'missing')], 1);
  run(['import', 'receipt', home], 1);
});

it('rejects invalid or repeated list filters and limits on reports', () => {
  for (const args of [
    ['list', '--month', '2025-00'], ['list', '--month', '2025-01', '--month', '2025-02'],
    ['list', '--limit'], ['list', '--limit', '0'], ['list', '--limit', '-1'], ['list', '--limit', '1.5'],
    ['list', '--limit', '9007199254740992'], ['list', '--limit', '1', '--limit', '2'], ['report', '--limit', '1'],
  ]) {
    expect(run(args, 2).error.code).toBe('usage');
  }
});

const header = 'date,amount,description\r\n';

it('maps CSV rows, preserves original bytes and deduplicates by content across paths', () => {
  const csv = header + '2024-02-29,-4.07,"Lunch, ""special"""\r\n2024-02-28,0.10,Refund\r\n';
  const hash = createHash('sha256').update(csv).digest('hex');
  const data = run(['import', 'csv', fixture('one.csv', csv)]).data;
  expect(data).toMatchObject({ hash, duplicate: false, transactions: 2 });
  expect(path.dirname(data.path)).toBe(path.join(home, 'books', 'sources'));
  expect(fs.readFileSync(data.path, 'utf8')).toBe(csv);
  expect(run(['import', 'csv', fixture('two.csv', csv)]).data.duplicate).toBe(true);
  expect(run(['list']).data.transactions).toMatchObject([
    { date: '2024-02-28', amount_cents: 10, description: 'Refund' },
    { date: '2024-02-29', amount_cents: -407, description: 'Lunch, "special"' },
  ]);
});

it('matches prior rows one for one and preserves excess copies, signs, dates and descriptions', () => {
  const first = fixture('first.csv', header + '2025-02-12,-1.25,Bus Fare\n'.repeat(2));
  run(['import', 'csv', first]);
  const next = fixture('next.csv', header + '2025-02-12,-1.25," BUS   fare "\n'.repeat(3)
    + '2025-02-12,1.25,Bus Fare\n2025-02-13,-1.25,Bus Fare\n2025-02-12,-1.25,Bus Fare 2');
  const data = run(['import', 'csv', next]).data;
  expect(data).toMatchObject({ duplicate: false, transactions: 4, skipped: 2, warning: expect.stringMatching(/overlap/i) });
  expect(data.warning).not.toMatch(/bus|2025|1\.25/i);
  expect(run(['import', 'csv', next, '--allow-overlap']).data).toMatchObject({ duplicate: true, transactions: 0 });
  expect(run(['list']).data.transactions).toHaveLength(6);
  expect(run(['report']).data).toMatchObject({ inflows_cents: 125, outflows_cents: 625 });
});

it('treats punctuation as word boundaries without merging distinct descriptions', () => {
  const row = '2025-11-12,-7.00,';
  const first = header + row + 'Metro/Store 2\n' + row + '...';
  run(['import', 'csv', fixture('first.csv', first)]);
  const descriptions = ['metro \u2013 store 2.', 'Metro Store 2', 'MetroStore 2', 'Metro Store 3', 'Metro Cafe 2', '---'];
  const next = fixture('next.csv', header + descriptions.map((text) => row + text).join('\n'));
  expect(run(['import', 'csv', next]).data).toMatchObject({ transactions: 5, skipped: 1 });
  expect(run(['list']).data.transactions).toMatchObject(
    ['Metro/Store 2', '...', ...descriptions.slice(1)].map((description) => ({ description })),
  );
});

it('warns for a fully skipped statement and keeps its original bytes and import identity', () => {
  run(['import', 'csv', fixture('one.csv', header + '2025-02-10,-7,Meal')]);
  const csv = header + '2025-02-10,-7.00,MEAL\n';
  const file = fixture('another.csv', csv);
  const result = spawnSync(process.execPath, [cli, 'books', 'import', 'csv', file], {
    encoding: 'utf8', env: { ...process.env, CLANKUTILS_HOME: home },
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toMatch(/warning.*skipped 1.*overlap/i);
  const repeat = run(['import', 'csv', file]).data;
  expect(repeat).toMatchObject({ duplicate: true, transactions: 0 });
  expect(fs.readFileSync(repeat.path, 'utf8')).toBe(csv);
  expect(run(['list']).data.transactions).toHaveLength(1);
});

it('allows overlaps only on the first import of a distinct statement', () => {
  run(['import', 'csv', fixture('one.csv', header + '2025-02-10,-7,Meal')]);
  const file = fixture('extra.csv', header + '2025-02-10,-7.00,meal');
  const args = ['import', 'csv', file, '--allow-overlap'];
  expect(run(args).data).toMatchObject({ duplicate: false, transactions: 1, skipped: 0 });
  expect(run(args).data).toMatchObject({ duplicate: true, transactions: 0 });
  expect(run(['list']).data.transactions).toHaveLength(2);
});

it('rejects the same bytes under another kind before parsing', () => {
  const file = fixture('one.csv', header + '2025-02-10,-7,Meal');
  run(['import', 'csv', file]);
  for (const kind of ['receipt', 'pdf']) {
    expect(run(['import', kind, file], 1, { PATH: '' }).error.message).toMatch(/already imported as csv/i);
  }
  expect(run(['list']).data.receipts).toEqual([]);
});

it('rejects an invalid statement as a unit without echoing or archiving its contents', () => {
  for (const row of ['2025-02-29,1.00,x', '2025-01-01,2.099,x', '2025-01-01,1,"x', '2025-01-01,1,']) {
    const source = header + '2025-01-02,1,Valid\n' + row;
    const error = run(['import', 'csv', fixture('bad.csv', source)], 1).error;
    expect(error.message).not.toContain(row);
  }
  expect(run(['list']).data.transactions).toEqual([]);
  const sources = path.join(home, 'books', 'sources');
  if (fs.existsSync(sources)) expect(fs.readdirSync(sources)).toEqual([]);
});

it('rolls back when the archive cannot be created and accepts a subsequent retry', () => {
  const file = fixture('bank.csv', header + '2025-02-12,-7,Meal');
  fs.mkdirSync(path.join(home, 'books'));
  const obstruction = fixture('books/sources', 'not a directory');
  run(['import', 'csv', file], 1);
  expect(run(['list']).data.transactions).toEqual([]);
  fs.unlinkSync(obstruction);
  expect(run(['import', 'csv', file]).data.duplicate).toBe(false);
});

it('flushes large JSON lists before the dispatcher exits', () => {
  const file = fixture('bank.csv', header + '2025-02-12,-7,Meal\n'.repeat(4000));
  run(['import', 'csv', file]);
  expect(run(['list']).data.transactions).toHaveLength(4000);
});

it('stores receipts with and without a parseable total', () => {
  const text = '2025-02-03\nSubtotal 8.00\nTOTAL: $9.23\n';
  const file = fixture('sale.txt', text);
  const { path: copy, hash } = run(['import', 'receipt', file]).data;
  expect(run(['import', 'receipt', file]).data.duplicate).toBe(true);
  expect(hash).toBe(createHash('sha256').update(text).digest('hex'));
  expect(fs.readFileSync(copy, 'utf8')).toBe(text);
  const image = fixture('scan.bin', Buffer.from([0, 255, 127, 128]));
  const other = run(['import', 'receipt', image]).data;
  const incomplete = run(['import', 'receipt', fixture('missing.txt', 'Subtotal 2.00\nTotal\n45678')]).data;
  const { receipts } = run(['list']).data;
  expect(receipts).toHaveLength(3);
  expect(receipts).toEqual(expect.arrayContaining([
    expect.objectContaining({ hash, path: copy, date: '2025-02-03', total_cents: 923 }),
    expect.objectContaining({ hash: other.hash, date: null, total_cents: null }),
    expect.objectContaining({ hash: incomplete.hash, date: null, total_cents: null }),
  ]));
});

it('parses properly grouped receipt totals as cents and covers a single matching debit', () => {
  run(['import', 'csv', fixture('bank.csv', header + '2025-02-10,-1234.56,Order\n'.repeat(2))]);
  run(['import', 'receipt', fixture('sale.txt', '2025-02-10\nTotal: $1,234.56')]);
  run(['import', 'receipt', fixture('bad.txt', '2025-02-11\nGrand Total $12,34.56')]);
  expect(run(['list']).data.receipts).toMatchObject([{ total_cents: 123456 }, { total_cents: null }]);
  expect(run(['report']).data.receipt_coverage).toEqual({ matched: 1, outflows: 2, covered_cents: 123456 });
});

it('filters both lists by month before limiting each, leaving the default list intact', () => {
  const csv = header + '2025-01-31,4,Prior\n2025-02-02,-2,Two\n2025-02-01,-1,One\n2025-03-01,3,Next';
  run(['import', 'csv', fixture('bank.csv', csv)]);
  run(['import', 'receipt', fixture('undated.txt', 'Total $5')]);
  run(['import', 'receipt', fixture('one.txt', '2025-02-01\nTotal $1')]);
  run(['import', 'receipt', fixture('two.txt', '2025-02-02\nTotal $2')]);
  const filtered = run(['list', '--month', '2025-02']).data;
  expect(filtered.transactions).toHaveLength(2);
  expect(filtered.receipts).toHaveLength(2);
  const limited = run(['list', '--limit', '1', '--month', '2025-02']).data;
  expect(limited.transactions).toMatchObject([{ date: '2025-02-01', amount_cents: -100 }]);
  expect(limited.receipts).toMatchObject([{ date: '2025-02-01', total_cents: 100 }]);
  expect(run(['list', '--month', '2025-02', '--limit', '1']).data).toEqual(limited);
  expect(run(['list', '--limit', '1']).data.receipts).toMatchObject([{ date: null }]);
  const all = run(['list']).data;
  expect(all.transactions).toHaveLength(4);
  expect(all.receipts).toHaveLength(3);
});

it('reports exact monthly totals and matches receipts to expenses one to one by date and amount', () => {
  const csv = header + [
    '2025-02-10,0.10,Deposit', '2025-02-12,0.20,Refund', '2025-02-12,-1.25,Bus',
    '2025-02-12,-1.25,Bus', '2025-02-14,-7.00,Meal', '2025-03-01,-4.00,Train',
  ].join('\n');
  run(['import', 'csv', fixture('bank.csv', csv)]);
  for (const [i, sale] of ['2025-02-12\nTotal 1.25', '2025-02-15\nTotal 7.00', 'Total 7.00',
    '2025-03-01\nTotal 4.00', '2025-03-01\nTotal 4.00\nCopy'].entries()) {
    run(['import', 'receipt', fixture(`sale${i}.txt`, sale)]);
  }
  expect(run(['report', '--month', '2025-02']).data).toEqual({
    month: '2025-02', inflows_cents: 30, outflows_cents: 950,
    receipt_coverage: { matched: 1, outflows: 3, covered_cents: 125 },
  });
  expect(run(['report']).data).toEqual({
    month: null, inflows_cents: 30, outflows_cents: 1350,
    receipt_coverage: { matched: 2, outflows: 4, covered_cents: 525 },
  });
  expect(run(['report', '--month', '2026-02']).data).toEqual({
    month: '2026-02', inflows_cents: 0, outflows_cents: 0,
    receipt_coverage: { matched: 0, outflows: 0, covered_cents: 0 },
  });
});

it('checks statement overlaps against concurrent commits', async () => {
  const files = [fixture('one.csv', header + '2025-02-12,-7,Meal'), fixture('two.csv', header + '2025-02-12,-7.00,meal')];
  const results = await Promise.all(files.map((file) =>
    promisify(execFile)(process.execPath, [cli, 'books', 'import', 'csv', file, '--json'], {
      env: { ...process.env, CLANKUTILS_HOME: home },
    })));
  expect(results.map(({ stdout }) => JSON.parse(stdout).data.skipped).sort()).toEqual([0, 1]);
  expect(run(['list']).data.transactions).toHaveLength(1);
});

it('commits a concurrent import once in a shared WAL database', async () => {
  const file = fixture('bank.csv', header + '2025-02-12,-7,Meal');
  const results = await Promise.all(Array.from({ length: 4 }, () =>
    promisify(execFile)(process.execPath, [cli, 'books', 'import', 'csv', file, '--json'], {
      env: { ...process.env, CLANKUTILS_HOME: home },
    })));
  expect(results.filter(({ stdout }) => !JSON.parse(stdout).data.duplicate)).toHaveLength(1);
  const db = new DatabaseSync(path.join(home, 'books', 'books.db'), { readOnly: true });
  try {
    expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
    for (const table of ['accounts', 'imports', 'transactions']) {
      expect(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n).toBe(1);
    }
  } finally {
    db.close();
  }
  expect(fs.readdirSync(path.join(home, 'books', 'sources'))).toHaveLength(1);
});

// One ASCII page, with byte offsets for the PDF cross-reference table.
function statementPdf(...lines: string[]) {
  if (!lines.length) lines = ['2025-02-10 Book Shop -12.34', '2025-02-11 Refund 5.60'];
  const text = lines.map((line) => `(${line}) Tj`).join(' 0 -10 Td ');
  const stream = `BT /F1 8 Tf 40 740 Td ${text} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  return `${pdf}${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

const hasPdf = spawnSync('pdftotext', ['-v']).status === 0;

it.runIf(hasPdf)('keeps November CSV totals when a PDF repeats 68 rows with 24 punctuation changes', () => {
  const amounts = ['-109.05', ...Array<string>(23).fill('-95.00'), '-113.94', ...Array<string>(43).fill('-113.00')];
  let csv = header + '2025-10-01,-1.00,Other month\n'.repeat(132);
  const pdf = [];
  for (const [i, amount] of amounts.entries()) {
    const date = `2025-11-${String(i % 28 + 1).padStart(2, '0')}`;
    const description = i < 24 ? 'Metro grocery, Montreal' : 'Book Shop';
    csv += `${date},${amount},"${description}"\n`;
    pdf.push(`${date} ${description.replace(',', '')} ${amount}`);
  }
  expect(run(['import', 'csv', fixture('year.csv', csv)]).data.transactions).toBe(200);
  const month = ['--month', '2025-11'];
  const baseline = run(['report', ...month]).data;
  expect(baseline).toMatchObject({ inflows_cents: 0, outflows_cents: 726699, receipt_coverage: { outflows: 68 } });
  const file = fixture('november.pdf', statementPdf(...pdf));
  expect.soft(run(['import', 'pdf', file]).data).toMatchObject({ transactions: 0, skipped: 68, duplicate: false });
  expect.soft(run(['list', ...month]).data.transactions).toHaveLength(68);
  expect(run(['report', ...month]).data).toEqual(baseline);
  expect(run(['import', 'pdf', file, '--allow-overlap']).data).toMatchObject({ duplicate: true, transactions: 0 });
});

it.runIf(hasPdf)('skips only overlapping CSV and PDF transactions in the same month', () => {
  const csv = fixture('statement.csv', header + '2025-02-10,-12.34,BOOK   shop\n2025-02-12,-2.00,Bus');
  run(['import', 'csv', csv]);
  const pdf = fixture('statement.pdf', statementPdf());
  expect(run(['import', 'pdf', pdf]).data).toMatchObject({ transactions: 1, skipped: 1, duplicate: false });
  expect(run(['import', 'pdf', pdf], 0, { PATH: '' }).data.duplicate).toBe(true);
  expect(run(['report', '--month', '2025-02']).data).toMatchObject({ inflows_cents: 560, outflows_cents: 1434 });
});

it.runIf(hasPdf)('extracts debits and credits from a PDF statement', () => {
  const file = fixture('statement.pdf', statementPdf());
  expect(run(['import', 'pdf', file]).data.transactions).toBe(2);
  expect(run(['list']).data.transactions).toEqual(expect.arrayContaining([
    expect.objectContaining({ date: '2025-02-10', description: 'Book Shop', amount_cents: -1234 }),
    expect.objectContaining({ date: '2025-02-11', description: 'Refund', amount_cents: 560 }),
  ]));
});

it.runIf(hasPdf)('rejects broken PDF input without recording transactions', () => {
  run(['import', 'pdf', fixture('broken.pdf', 'invalid PDF')], 1);
  run(['import', 'pdf', fixture('empty.pdf', statementPdf('Statement', 'No transactions'))], 1);
  const balance = statementPdf('2025-02-10 Book Shop -12.34 250.00');
  run(['import', 'pdf', fixture('balance.pdf', balance)], 1);
  expect(run(['list']).data.transactions).toEqual([]);
});

it.runIf(hasPdf)('reads the date and total from a text PDF receipt', () => {
  const file = fixture('receipt.pdf', statementPdf('Date: 2025-02-10', 'Grand Total $12.34'));
  run(['import', 'receipt', file]);
  expect(run(['list']).data.receipts).toMatchObject([{ date: '2025-02-10', total_cents: 1234 }]);
});

it('gives an install hint when pdftotext is missing', () => {
  const file = fixture('statement.pdf', statementPdf());
  const { error } = run(['import', 'pdf', file], 1, { PATH: '' });
  expect(error.hint).toMatch(/pdftotext|poppler/i);
});
