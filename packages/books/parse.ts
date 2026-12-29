import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';

export type Kind = 'csv' | 'pdf' | 'receipt';

export class ImportError extends Error {
  hint: string;

  constructor(message: string, hint: string) {
    super(message);
    this.hint = hint;
  }
}

function date(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(value);
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(value) ? value : null;
}

// Build cents from digits so a decimal never takes a floating point round trip.
function cents(value: string): number | null {
  const match = /^([+-]?\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const amount = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}

function pdfText(source: Buffer): string {
  const result = spawnSync('pdftotext', ['-layout', '-', '-'], {
    input: source, encoding: 'utf8', timeout: 15_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error && 'code' in result.error && result.error.code === 'ENOENT') {
    throw new ImportError('pdftotext not found', 'Install poppler-utils and put pdftotext on PATH.');
  }
  if (result.error || result.status !== 0) {
    throw new ImportError('pdftotext failed', 'Check that the PDF is readable and unlocked.');
  }
  return result.stdout;
}

const field = '"(?:[^"]|"")*"|[^",]*';
const csvRow = new RegExp(`^(${field}),(${field}),(${field})$`);

function csvFields(line: string) {
  return csvRow.exec(line)?.slice(1).map((cell) =>
    cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell.trim());
}

function pdfFields(line: string) {
  const match = /^(\S+)\s+(.+?)\s+(\S+)$/.exec(line);
  // A second amount may be a running balance. Never book it as the transaction.
  if (!match || /(?:^|\s)[+-]?\$?[\d,]+\.\d{2}$/.test(match[2]!)) return;
  return [match[1], match[3], match[2]];
}

export function statement(kind: 'csv' | 'pdf', source: Buffer) {
  const csv = kind === 'csv';
  const hint = csv
    ? 'Use UTF-8 CSV with header date,amount,description and YYYY-MM-DD dates.'
    : 'Use a text PDF with one YYYY-MM-DD description amount per line.';
  if (csv && !isUtf8(source)) throw new ImportError('Invalid CSV encoding', hint);
  const text = csv ? source.toString('utf8') : pdfText(source);
  const lines = text.trim().split(/\r?\n/);
  if (csv && csvFields(lines[0] ?? '')?.join(',').toLowerCase() !== 'date,amount,description') {
    throw new ImportError('Invalid CSV header', hint);
  }

  const transactions = [];
  for (let i = csv ? 1 : 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line || (!csv && !/^\d{4}-\d{2}-\d{2}\b/.test(line))) continue;
    const [rawDate, rawAmount, rawDescription] = (csv ? csvFields(line) : pdfFields(line)) ?? [];
    const day = date(rawDate ?? '');
    const amount = cents(rawAmount ?? '');
    const description = rawDescription?.trim();
    if (!day || amount === null || !description || line.includes('\0')) {
      throw new ImportError(`Invalid transaction on line ${i + 1}`, hint);
    }
    transactions.push({ date: day, amount_cents: amount, description });
  }
  if (!transactions.length) throw new ImportError('No transactions found', hint);
  return transactions;
}

export function receipt(source: Buffer) {
  const pdf = source.subarray(0, 5).toString() === '%PDF-';
  const text = pdf ? pdfText(source) : isUtf8(source) ? source.toString('utf8') : '';
  const day = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const total = text.match(/^[ \t]*(?:grand[ \t]+)?total\b(?:[ \t]*:)?[ \t]*(?:\$[ \t]*)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)[ \t]*$/im)?.[1];
  return { date: date(day ?? ''), total_cents: cents(total?.replaceAll(',', '') ?? '') };
}
