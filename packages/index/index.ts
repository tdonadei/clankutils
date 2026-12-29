import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { build, search } from './documents';

const usage = `Search local files with SQLite FTS5.

Usage:
  clank index build [root] [--json]                Refresh a directory (default .)
  clank index search <query> [--limit N] [--json]  Find a word or phrase, best first
  clank index status [--json]                      Count indexed documents
  clank index --help [--json]                      Show help

Search returns up to 20 hits by default. Use a positive integer for --limit.
Matching filenames and paths boost text hits.

JSON data:
  build   { root, indexed, skipped_count, skipped: [{ path, reason, hint }] }
  search  { hits: [{ path, line, rank, snippet }] }
  status  { documents }
  help    { usage }

State: $CLANKUTILS_HOME/index/index.db
Without pdftotext (poppler-utils), builds keep previous text for existing PDFs.
`;

async function openIndex(home: string) {
  const file = path.join(home, 'index', 'index.db');
  // WAL setup can return SQLITE_BUSY before openSqlite sets the busy timeout.
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  for (let wait = 25; ; wait *= 2) {
    try {
      return openSqlite(file);
    } catch (error) {
      const remaining = deadline - Date.now();
      if (!(error instanceof Error) || !('errcode' in error) || error.errcode !== 5 || remaining <= 0) throw error;
      await delay(Math.min(remaining, wait));
    }
  }
}

export const tool: ToolModule = {
  meta: {
    name: 'index',
    phase: 1,
    status: 'available',
    summary: 'Local workspace and PDF FTS5 search with ranked snippets and line numbers',
    aliases: [],
  },
  async run(args, ctx) {
    if (args.includes('-h') || args.includes('--help')) {
      return writeToolSuccess(ctx, 'index', { usage }, usage);
    }
    const argv = args.filter((arg) => arg !== '--json');
    let limit = 20;
    const option = argv[0] === 'search' ? argv.indexOf('--limit') : -1;
    if (option >= 0) {
      const [, raw = ''] = argv.splice(option, 2);
      limit = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(limit) || limit < 1) {
        return writeToolFailure(ctx, 'usage', '--limit requires a positive integer', 'Run clank index --help', EXIT_USAGE);
      }
    }
    const [command, value = ''] = argv;
    const valid = (command === 'build' && argv.length <= 2)
      || (command === 'search' && argv.length === 2)
      || (command === 'status' && argv.length === 1);
    if (!valid || argv.some((arg) => arg.startsWith('-') || !arg.trim())) {
      return writeToolFailure(ctx, 'usage', 'Invalid index command or arguments', 'Run clank index --help', EXIT_USAGE);
    }

    let db: DatabaseSync | undefined;
    try {
      db = await openIndex(ctx.home);
      db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS documents
        USING fts5(path UNINDEXED, kind UNINDEXED, body, mtime UNINDEXED)`);
      if (command === 'build') {
        const data = build(db, fs.realpathSync(value || '.'), fs.realpathSync(ctx.home));
        const lines = [`Indexed ${data.indexed} files in ${data.root}, skipped ${data.skipped_count}`];
        for (const skip of data.skipped) lines.push(`Skip ${skip.path}: ${skip.reason}. ${skip.hint}`);
        return writeToolSuccess(ctx, 'index', data, lines.join('\n'));
      }
      if (command === 'search') {
        const hits = search(db, value, limit);
        const lines = hits.map((hit) => `${hit.path}:${hit.line}: ${hit.snippet.replace(/\s+/g, ' ')}`);
        return writeToolSuccess(ctx, 'index', { hits }, lines.join('\n') || 'No matches');
      }
      const data = db.prepare('SELECT count(*) AS documents FROM documents').get()!;
      return writeToolSuccess(ctx, 'index', data, `Documents: ${data.documents}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return writeToolFailure(ctx, 'runtime', message, 'Check the root and CLANKUTILS_HOME permissions', EXIT_RUNTIME);
    } finally {
      db?.close();
      // The dispatcher exits immediately after run, even when a pipe is still draining.
      if (process.stdout.writableNeedDrain) await once(process.stdout, 'drain');
    }
  },
};
