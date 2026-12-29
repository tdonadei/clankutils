import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import { ImportError, receipt, statement, type Kind } from './parse';

async function connect(file: string) {
  // Concurrent first opens can race on journal_mode before core sets busy_timeout.
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  for (let wait = 10; ; wait = Math.min(500, wait * 2)) {
    try {
      return openSqlite(file);
    } catch (error) {
      if (!(error instanceof Error && 'errcode' in error && error.errcode === 5) || Date.now() >= deadline) throw error;
      await delay(wait);
    }
  }
}

export async function openBooks(root: string) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = await connect(path.join(root, 'books.db'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS imports (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      hash TEXT NOT NULL REFERENCES imports(hash),
      date TEXT NOT NULL, amount_cents INTEGER NOT NULL, description TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS transactions_date ON transactions(date);
    CREATE TABLE IF NOT EXISTS receipts (
      hash TEXT PRIMARY KEY REFERENCES imports(hash),
      date TEXT, total_cents INTEGER
    );
  `);
  return db;
}

function rowKey(row: Record<string, unknown>) {
  const text = String(row.description).normalize().toLowerCase();
  // Preserve word boundaries and avoid a shared empty key for punctuation-only descriptions.
  const description = text.replace(/[\s\p{P}]+/gu, ' ').trim() || text;
  return `${row.date}/${row.amount_cents}/${description}`;
}

function withoutOverlaps(db: DatabaseSync, rows: ReturnType<typeof statement>) {
  // Count only earlier sources. Each booked row can exclude one incoming copy.
  const prior = new Map<string, number>();
  const onDate = db.prepare('SELECT date, amount_cents, description FROM transactions WHERE account_id = 1 AND date = ?');
  for (const day of new Set(rows.map((row) => row.date))) {
    for (const row of onDate.iterate(day)) {
      const key = rowKey(row);
      prior.set(key, (prior.get(key) ?? 0) + 1);
    }
  }
  return rows.filter((row) => {
    const key = rowKey(row);
    const remaining = prior.get(key);
    if (!remaining) return true;
    prior.set(key, remaining - 1);
    return false;
  });
}

export function importSource(db: DatabaseSync, root: string, kind: Kind, file: string, allowOverlap = false) {
  if (!fs.statSync(file).isFile()) {
    throw new ImportError('Expected a regular file', 'Pass a local statement or receipt file.');
  }
  // Hash, parse and archive the same bytes even if the input file changes.
  const source = fs.readFileSync(file);
  const hash = createHash('sha256').update(source).digest('hex');
  const copy = path.join(root, 'sources', hash);
  const lookup = db.prepare('SELECT kind, path FROM imports WHERE hash = ?');
  function duplicate() {
    const previous = lookup.get(hash);
    if (!previous) return;
    if (previous.kind !== kind) {
      throw new ImportError(`File already imported as ${previous.kind}`, 'Use the original import kind for these bytes.');
    }
    return { kind, path: previous.path, hash, duplicate: true, transactions: 0, skipped: 0 };
  }
  const previous = duplicate();
  if (previous) return previous;

  const rows = kind === 'receipt' ? [] : statement(kind, source);
  const sale = kind === 'receipt' ? receipt(source) : null;
  const temporary = `${copy}.${randomUUID()}`;
  let archived = false;
  db.exec('BEGIN IMMEDIATE');
  try {
    // A concurrent writer may have finished while we parsed the file.
    const existing = duplicate();
    if (existing) {
      db.exec('COMMIT');
      return existing;
    }
    const accepted = sale || allowOverlap ? rows : withoutOverlaps(db, rows);
    db.prepare('INSERT INTO imports (hash, kind, path) VALUES (?, ?, ?)').run(hash, kind, copy);
    if (sale) {
      db.prepare('INSERT INTO receipts (hash, date, total_cents) VALUES (?, ?, ?)').run(hash, sale.date, sale.total_cents);
    } else {
      db.exec("INSERT OR IGNORE INTO accounts VALUES (1, 'default')");
      const insert = db.prepare(`
        INSERT INTO transactions (account_id, hash, date, amount_cents, description)
        VALUES (1, ?, ?, ?, ?)
      `);
      for (const row of accepted) insert.run(hash, row.date, row.amount_cents, row.description);
    }
    fs.mkdirSync(path.dirname(copy), { recursive: true, mode: 0o700 });
    fs.writeFileSync(temporary, source, { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(temporary, copy);
    archived = true;
    db.exec('COMMIT');
    return { kind, hash, path: copy, duplicate: false, transactions: accepted.length, skipped: rows.length - accepted.length };
  } catch (error) {
    if (db.isTransaction) {
      fs.rmSync(archived ? copy : temporary, { force: true });
      db.exec('ROLLBACK');
    }
    throw error;
  }
}

export function list(db: DatabaseSync, month: string | null, limit: number | null) {
  db.exec('BEGIN');
  const transactions = db.prepare(`
    SELECT date, amount_cents, description FROM transactions
    WHERE $month IS NULL OR substr(date, 1, 7) = $month
    ORDER BY date, id LIMIT $limit
  `).all({ $month: month, $limit: limit ?? -1 });
  const receipts = db.prepare(`
    SELECT date, total_cents, path, hash FROM receipts JOIN imports USING (hash)
    WHERE $month IS NULL OR substr(date, 1, 7) = $month
    ORDER BY date, hash LIMIT $limit
  `).all({ $month: month, $limit: limit ?? -1 });
  db.exec('COMMIT');
  return { transactions, receipts };
}

export function report(db: DatabaseSync, month: string | null) {
  // Match groups rather than joining individual rows: each receipt covers at most one outflow.
  const groups = db.prepare(`
    WITH amounts AS (
      SELECT date, amount_cents, COUNT(*) AS entries FROM transactions
      WHERE $month IS NULL OR substr(date, 1, 7) = $month
      GROUP BY date, amount_cents
    ), sales AS (
      SELECT date, total_cents, COUNT(*) AS proofs FROM receipts GROUP BY date, total_cents
    )
    SELECT amount_cents, entries, min(entries, coalesce(proofs, 0)) AS matched
    FROM amounts LEFT JOIN sales ON sales.date = amounts.date AND total_cents = -amount_cents
  `);
  let inflows_cents = 0;
  let outflows_cents = 0;
  const receipt_coverage = { matched: 0, outflows: 0, covered_cents: 0 };
  for (const row of groups.iterate({ $month: month })) {
    const amount = Number(row.amount_cents);
    const count = Number(row.entries);
    if (amount < 0) {
      outflows_cents += -amount * count;
      receipt_coverage.outflows += count;
      receipt_coverage.matched += Number(row.matched);
      receipt_coverage.covered_cents += -amount * Number(row.matched);
    } else {
      inflows_cents += amount * count;
    }
  }
  if (!Number.isSafeInteger(inflows_cents) || !Number.isSafeInteger(outflows_cents)) {
    throw new Error('Report totals exceed the safe integer range');
  }
  return { month, inflows_cents, outflows_cents, receipt_coverage };
}
