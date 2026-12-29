import path from 'node:path';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { ImportError, type Kind } from './parse';
import { importSource, list, openBooks, report } from './store';

const usage = `books
Import statements and receipts locally. Also available as clank-books.

  clank books import csv <file> [--allow-overlap] [--json]
  clank books import pdf <file> [--allow-overlap] [--json]
  clank books import receipt <file> [--json]
  clank books list [--month <YYYY-MM>] [--limit <N>] [--json]
  clank books report [--month <YYYY-MM>] [--json]
  clank books --help [--json]

CSV header: date,amount,description. PDF rows: YYYY-MM-DD description amount.
Use YYYY-MM-DD dates and negative amounts for expenses. PDFs need pdftotext.
Skip matching date, amount and normalized description across statements.
Use --allow-overlap on first import to keep matches. Replays add no rows.
List all rows by default. Limit each list to N rows after filtering by month.
Report defaults to all months. Match one receipt per outflow by date and amount.

JSON data:
  import  {kind, hash, path, duplicate, transactions, skipped, warning}
  list    {transactions: [{date, amount_cents, description}],
           receipts: [{date, total_cents, path, hash}]}
  report  {month, inflows_cents, outflows_cents,
           receipt_coverage: {matched, outflows, covered_cents}}
  help    {status, usage}
`;

function money(cents: number) {
  const digits = Math.abs(cents).toString().padStart(3, '0');
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

type Command =
  | { name: 'import'; kind: Kind; file: string; allowOverlap: boolean }
  | { name: 'list' | 'report'; month: string | null; limit: number | null };

function command(args: string[]): Command | undefined {
  const [name, ...parts] = args.filter((arg) => arg !== '--json');
  if (name === 'import') {
    const allowOverlap = parts.includes('--allow-overlap');
    const [kind, file] = parts.filter((arg) => arg !== '--allow-overlap');
    if (parts.length !== (allowOverlap ? 3 : 2) || !file || file.startsWith('-')) return;
    if (kind === 'csv' || kind === 'pdf' || (kind === 'receipt' && !allowOverlap)) {
      return { name, kind, file, allowOverlap };
    }
    return;
  }
  if (name !== 'list' && name !== 'report') return;
  let month = null;
  let limit = null;
  for (let i = 0; i < parts.length; i += 2) {
    const option = parts[i];
    const value = parts[i + 1] ?? '';
    if (option === '--month' && month === null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
      month = value;
    } else if (name === 'list' && option === '--limit' && limit === null
      && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0) {
      limit = Number(value);
    } else return;
  }
  return { name, month, limit };
}

export const tool: ToolModule = {
  meta: {
    name: 'books',
    phase: 3,
    status: 'available',
    summary: 'Local SQLite finance and receipt warehouse from bank CSVs, PDF statements, and receipts',
    aliases: [],
  },
  async run(args, ctx) {
    const ok = (data: unknown, human: string) => writeToolSuccess(ctx, 'books', data, human);
    if (args.includes('--help') || args.includes('-h')) return ok({ status: tool.meta.status, usage }, usage);
    const action = command(args);
    if (!action) {
      return writeToolFailure(ctx, 'usage', 'Invalid books arguments', 'Run clank books --help', EXIT_USAGE);
    }

    const root = path.join(ctx.home, 'books');
    let db;
    try {
      db = await openBooks(root);
      if (action.name === 'import') {
        const data = importSource(db, root, action.kind, action.file, action.allowOverlap);
        const warning = data.skipped
          ? `Skipped ${data.skipped} overlapping transaction${data.skipped === 1 ? '' : 's'} already on file.`
          : null;
        if (warning && !ctx.json) ctx.io.stderr(`Warning: ${warning}\n`);
        return ok({ ...data, warning }, `${data.duplicate ? 'Already imported' : 'Imported'} ${data.path}`);
      }
      if (action.name === 'list') {
        const data = list(db, action.month, action.limit);
        const lines = ctx.json ? [] : [
          ...data.transactions.map((t) => `${t.date}\t${money(Number(t.amount_cents))}\t${t.description}`),
          ...data.receipts.map((r) => `${r.date ?? '-'}\t${r.total_cents === null ? '-' : money(Number(r.total_cents))}\t${r.path}`),
        ];
        const result = ok(data, lines.join('\n') || 'No transactions or receipts');
        // The dispatcher exits immediately. Let a large piped list finish first.
        if (process.stdout.writableLength) {
          await new Promise<void>((resolve) => process.stdout.write('', () => resolve()));
        }
        return result;
      }
      const data = report(db, action.month);
      const coverage = data.receipt_coverage;
      return ok(data, [
        data.month ?? 'All months',
        `Inflows   ${money(data.inflows_cents)}`,
        `Outflows  ${money(data.outflows_cents)}`,
        `Receipts  ${coverage.matched}/${coverage.outflows} covering ${money(coverage.covered_cents)}`,
      ].join('\n'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Books failed';
      const hint = error instanceof ImportError ? error.hint : 'Check input files and CLANKUTILS_HOME permissions.';
      return writeToolFailure(ctx, 'runtime', message, hint, EXIT_RUNTIME);
    } finally {
      db?.close();
    }
  },
};
