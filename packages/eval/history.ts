import { setTimeout as wait } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import type { Result } from './fixtures';

// On first use, SQLite can return SQLITE_BUSY while enabling WAL before busy_timeout is set.
async function openHistory(file: string) {
  const deadline = performance.now() + DEFAULT_BUSY_TIMEOUT_MS;
  for (let delay = 10; ; delay = Math.min(250, delay * 2)) {
    try {
      return openSqlite(file);
    } catch (error) {
      if ((error as { errcode?: number }).errcode !== 5 || performance.now() >= deadline) throw error;
      await wait(delay);
    }
  }
}

export async function saveRun(file: string, startedAt: number, results: Result[]): Promise<void> {
  const db = await openHistory(file);
  try {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS runs (
        id INTEGER PRIMARY KEY, started_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cases (
        id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs(id),
        name TEXT NOT NULL, ok INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS timings (
        case_id INTEGER PRIMARY KEY REFERENCES cases(id), duration_ms INTEGER NOT NULL
      );
    `);
    const run = db.prepare('INSERT INTO runs (started_at) VALUES (?)').run(startedAt);
    const addCase = db.prepare('INSERT INTO cases (run_id, name, ok) VALUES (?, ?, ?)');
    const addTiming = db.prepare('INSERT INTO timings (case_id, duration_ms) VALUES (?, ?)');
    for (const result of results) {
      const row = addCase.run(run.lastInsertRowid, result.name, Number(result.ok));
      addTiming.run(row.lastInsertRowid, result.duration_ms);
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}
