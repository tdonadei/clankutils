import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import type { ToolModule } from '../core/tool';
import { writeToolFailure, writeToolSuccess } from '../core/tool';
import { check, CheckError } from './check';

async function openWatch(home: string) {
  const file = path.join(home, 'watch', 'watch.db');
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  // Concurrent first opens can hit SQLITE_BUSY while enabling WAL, before busy_timeout is set.
  for (let wait = 20; ; wait = Math.min(wait * 2, 500)) {
    try {
      return openSqlite(file);
    } catch (error) {
      if (!(error instanceof Error && 'errcode' in error && error.errcode === 5) || Date.now() >= deadline) {
        throw error;
      }
      await delay(wait);
    }
  }
}

const usage = `Compare web pages, JSON endpoints and RSS feeds.

  clank watch add <url> [--kind auto|html|json|rss] [--json]
  clank watch remove <id> [--json]
  clank watch list [--json]
  clank watch check [--changed-only] [--json]
  clank watch --help [--json]

Use HTTP or HTTPS URLs. RSS checks require python3.
Check reports new, unchanged or changed. --changed-only omits new and unchanged targets.

JSON success contains ok, tool, data and meta.duration_ms.
Failure contains ok: false and error { code, message, hint }.

Data by command
  add     { target: { id, url, kind, created_at } }
  remove  { id, removed }
  list    { targets: [target] }
  check   { results: [{ id, url, status, hash, diff? }] }
          Changed targets include diff { offset_bytes, removed_bytes, added_bytes }.
  help    { usage }
`;

export const tool: ToolModule = {
  meta: {
    name: 'watch',
    phase: 1,
    status: 'available',
    summary: 'Local SQLite web, JSON, and RSS diff watcher with --changed-only --json',
    aliases: [],
  },
  async run(args, ctx) {
    const [command = '', ...rest] = args.filter(arg => arg !== '--json');
    const [value = '', flag, kind = 'auto'] = rest;
    const ok = (data: unknown, human: string) => writeToolSuccess(ctx, 'watch', data, human);
    const usageError = (message: string) => writeToolFailure(ctx, 'usage', message, 'Run clank watch --help', 2);
    const help = ['-h', '--help'];
    const subcommand = ['add', 'remove', 'list', 'check'].includes(command);
    if ((!rest.length && help.includes(command)) || (subcommand && rest.length === 1 && help.includes(value))) {
      return ok({ usage }, usage);
    }

    if (command === 'add') {
      const url = !/\p{Cc}/u.test(value) && URL.parse(value);
      if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        return usageError('Expected an HTTP or HTTPS URL without credentials');
      }
      const validKind = rest.length === 3 && flag === '--kind' && ['auto', 'html', 'json', 'rss'].includes(kind);
      if (rest.length !== 1 && !validKind) {
        return usageError('Expected --kind auto|html|json|rss');
      }
    } else if (command === 'remove') {
      if (rest.length !== 1 || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
        return usageError('Expected a positive target id');
      }
    } else if (command === 'list') {
      if (rest.length) return usageError('Unexpected argument to list');
    } else if (command === 'check') {
      if (rest.length && (rest.length !== 1 || value !== '--changed-only')) return usageError('Expected --changed-only');
    } else {
      return usageError('Expected watch add, remove, list or check');
    }

    let db;
    try {
      db = await openWatch(ctx.home);
      db.exec(`
        CREATE TABLE IF NOT EXISTS targets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          url TEXT NOT NULL,
          kind TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (url, kind)
        );
        CREATE TABLE IF NOT EXISTS snapshots (
          target_id INTEGER PRIMARY KEY REFERENCES targets(id) ON DELETE CASCADE,
          fetched_at TEXT NOT NULL,
          hash TEXT NOT NULL,
          body TEXT NOT NULL
        );
      `);
      if (command === 'add') {
        const target = db.prepare(`
          INSERT INTO targets (url, kind, created_at) VALUES (?, ?, ?)
          ON CONFLICT(url, kind) DO UPDATE SET url = excluded.url RETURNING *
        `).get(value, kind, new Date().toISOString())!;
        return ok({ target }, `${target.id} ${target.kind} ${target.url}`);
      }
      if (command === 'remove') {
        const id = Number(value);
        const removed = db.prepare('DELETE FROM targets WHERE id = ?').run(id).changes === 1;
        return ok({ id, removed }, `${id} ${removed ? 'removed' : 'not found'}`);
      }
      if (command === 'list') {
        const targets = db.prepare('SELECT * FROM targets ORDER BY id').all();
        const lines = targets.map(t => `${t.id} ${t.kind} ${t.url}`);
        return ok({ targets }, lines.join('\n') || 'No targets');
      }
      const results = await check(db, value === '--changed-only');
      const lines = results.map(({ id, url, status, diff }) => {
        const summary = diff ? ` at byte ${diff.offset_bytes} (-${diff.removed_bytes} +${diff.added_bytes} bytes)` : '';
        return `${id} ${status} ${url}${summary}`;
      });
      return ok({ results }, lines.join('\n') || (value ? 'No changes' : 'No targets'));
    } catch (error) {
      if (error instanceof CheckError) return writeToolFailure(ctx, 'runtime', error.message, error.hint, 1);
      return writeToolFailure(ctx, 'runtime', 'Cannot use watch database', 'Check CLANKUTILS_HOME and retry', 1);
    } finally {
      db?.close();
    }
  },
};
