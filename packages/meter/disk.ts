import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { writeToolSuccess, type ToolContext } from '../core/tool';

function cacheBytes(file: string): number {
  // Skip links and entries removed by other assistants during the scan.
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat?.isFile()) return stat.size;
  if (!stat?.isDirectory()) return 0;

  let entries: string[];
  try {
    entries = fs.readdirSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
  let size = 0;
  for (const entry of entries) size += cacheBytes(path.join(file, entry));
  return size;
}

export function disk(db: DatabaseSync, ctx: ToolContext) {
  const stats = fs.statfsSync('/workspace');
  const workspace = {
    path: '/workspace',
    total_bytes: stats.blocks * stats.bsize,
    used_bytes: (stats.blocks - stats.bfree) * stats.bsize,
    available_bytes: stats.bavail * stats.bsize,
  };
  const cachePath = path.join(ctx.home, 'cache');
  const cache = { path: cachePath, size_bytes: cacheBytes(cachePath) };
  const recorded_at = new Date().toISOString();

  db.exec(`
    CREATE TABLE IF NOT EXISTS disk_samples (
      recorded_at TEXT NOT NULL,
      total_bytes INTEGER NOT NULL,
      used_bytes INTEGER NOT NULL,
      available_bytes INTEGER NOT NULL,
      cache_bytes INTEGER NOT NULL
    )
  `);
  db.prepare(`
    INSERT INTO disk_samples (recorded_at, total_bytes, used_bytes, available_bytes, cache_bytes)
    VALUES (?, ?, ?, ?, ?)
  `).run(recorded_at, workspace.total_bytes, workspace.used_bytes, workspace.available_bytes, cache.size_bytes);

  const human = `/workspace  ${workspace.used_bytes} of ${workspace.total_bytes} bytes used, ${workspace.available_bytes} available
${cache.path}  ${cache.size_bytes} bytes`;
  return writeToolSuccess(ctx, 'meter', { recorded_at, workspace, cache }, human);
}
