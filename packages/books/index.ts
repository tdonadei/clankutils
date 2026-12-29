import path from 'node:path';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { ImportError, type Kind } from './parse';
import { importSource, list, openBooks, report } from './store';

const usage = `books
Import statements and receipts locally. Also available as clank-books.

  clank books import csv <file> [--json]
  clank books import pdf <file> [--json]
  clank books import receipt <file> [--json]
  clank books list [--json]
  clank books report [--month <YYYY-MM>] [--json]
  clank books --help [--json]

CSV header: date,amount,description. PDF rows: YYYY-MM-DD description amount.
Use YYYY-MM-DD dates and negative amounts for expenses. PDFs need pdftotext.
Report defaults to all months. Match one receipt per outflow by date and amount.

JSON data:
  import  {kind, hash, path, duplicate, transactions} (new transaction count)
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

type Command = { name: 'import'; kind: Kind; file: string } | { name: 'list' } | { name: 'report'; month: string | null };

function command(args: string[]): Command | undefined {
  const parts = args.filter((arg) => arg !== '--json');
  const [name, option, value] = parts;
  if (name === 'list' && parts.length === 1) return { name };
  if (name === 'report' && parts.length === 1) return { name, month: null };
  if (parts.length !== 3 || !value || value.startsWith('-')) return;
  if (name === 'import' && (option === 'csv' || option === 'pdf' || option === 'receipt')) {
    return { name, kind: option, file: value };
  }
  if (name === 'report' && option === '--month' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    return { name, month: value };
  }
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
        const data = importSource(db, root, action.kind, action.file);
        return ok(data, `${data.duplicate ? 'Already imported' : 'Imported'} ${data.path}`);
      }
      if (action.name === 'list') {
        const data = list(db);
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
