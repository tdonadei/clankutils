import { once } from 'node:events';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import { writeToolFailure, writeToolSuccess, type ToolContext, type ToolModule } from '../core/tool';
import { disk } from './disk';

const statuses = ['ok', 'fail', 'nochange'] as const;
const SQLITE_BUSY = 5;

const usage = `meter
Record routine outcomes and measure local disk usage.

  clank meter record <name> --status ok|fail|nochange [--json]
  clank meter report [--json]
  clank meter disk [--json]
  clank meter --help [--json]

Use clank-meter for the same commands.

JSON data
  record   name, status, recorded_at (UTC)
  report   routines[] with name, total, counts and rates (0 to 1)
           counts and rates each contain ok, fail and nochange
  disk     recorded_at (UTC), workspace {path, total_bytes, used_bytes,
           available_bytes} and cache {path, size_bytes}
  help     status, usage
`;

async function openMeter(home: string) {
  const file = path.join(home, 'meter', 'meter.db');
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  // Concurrent first opens can hit SQLITE_BUSY while enabling WAL, before busy_timeout is set.
  for (;;) {
    try {
      return openSqlite(file);
    } catch (error) {
      // Extended codes such as SQLITE_BUSY_RECOVERY share the low byte.
      const code = error instanceof Error && 'errcode' in error ? Number(error.errcode) : 0;
      if ((code & 0xff) !== SQLITE_BUSY || Date.now() >= deadline) throw error;
      await delay(25);
    }
  }
}

function report(db: DatabaseSync, ctx: ToolContext) {
  const rows = db.prepare(`
    SELECT name, count(*) AS total, sum(status = 'ok') AS ok,
           sum(status = 'fail') AS fail, sum(status = 'nochange') AS nochange
    FROM events GROUP BY name ORDER BY name
  `).all();
  const routines = rows.map((row) => {
    const total = Number(row.total);
    const counts = { ok: Number(row.ok), fail: Number(row.fail), nochange: Number(row.nochange) };
    const rates = { ok: counts.ok / total, fail: counts.fail / total, nochange: counts.nochange / total };
    return { name: row.name, total, counts, rates };
  });
  const lines = routines.map(({ name, counts, rates }) => {
    const fields = statuses.map((status) =>
      `${status} ${counts[status]} (${Math.round(rates[status] * 10000) / 100}%)`);
    return [name, ...fields].join('  ');
  });
  return writeToolSuccess(ctx, 'meter', { routines }, lines.join('\n') || 'No events recorded');
}

export const tool: ToolModule = {
  meta: {
    name: 'meter',
    phase: 3,
    status: 'available',
    summary: 'Local routine telemetry, no-change rates, script failures, and /workspace disk and cache report',
    aliases: [],
  },
  async run(args, ctx) {
    if (args.includes('--help') || args.includes('-h')) {
      return writeToolSuccess(ctx, 'meter', { status: tool.meta.status, usage }, usage);
    }
    const params = args.filter((arg) => arg !== '--json');
    const [command, name = '', flag, status = ''] = params;
    const help = 'Run clank meter --help';
    if (command === 'record') {
      if (params.length !== 4 || !name.trim() || name.startsWith('-') ||
          flag !== '--status' || !statuses.some((value) => value === status)) {
        return writeToolFailure(ctx, 'usage', 'Expected record <name> --status ok|fail|nochange', help, EXIT_USAGE);
      }
    } else if ((command !== 'report' && command !== 'disk') || params.length !== 1) {
      return writeToolFailure(ctx, 'usage', 'Expected record, report or disk', help, EXIT_USAGE);
    }

    let db: DatabaseSync | undefined;
    try {
      db = await openMeter(ctx.home);
      if (command === 'disk') return disk(db, ctx);
      db.exec(`
        CREATE TABLE IF NOT EXISTS events (
          name TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('ok', 'fail', 'nochange')),
          recorded_at TEXT NOT NULL
        )
      `);
      if (command === 'report') {
        const result = report(db, ctx);
        // The dispatcher exits immediately on return. Let large piped reports finish first.
        if (process.stdout.writableNeedDrain) await once(process.stdout, 'drain');
        return result;
      }
      const recorded_at = new Date().toISOString();
      db.prepare('INSERT INTO events (name, status, recorded_at) VALUES (?, ?, ?)').run(name, status, recorded_at);
      return writeToolSuccess(ctx, 'meter', { name, status, recorded_at }, `${recorded_at}  ${name}  ${status}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const hint = command === 'disk' ? 'Check /workspace and CLANKUTILS_HOME' : 'Check CLANKUTILS_HOME permissions';
      return writeToolFailure(ctx, 'runtime', message, hint, EXIT_RUNTIME);
    } finally {
      db?.close();
    }
  },
};
