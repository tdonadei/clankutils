import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';

export async function openBoard(dir: string) {
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  for (;;) {
    try {
      return openSqlite(path.join(dir, 'board.db'));
    } catch (error) {
      // WAL is enabled before busy_timeout. Retry only SQLITE_BUSY (primary code 5) on open.
      const busy = error instanceof Error && 'errcode' in error && (Number(error.errcode) & 0xff) === 5;
      if (!busy || Date.now() >= deadline) throw error;
      await setTimeout(20);
    }
  }
}

export const schema = `
  CREATE TABLE IF NOT EXISTS checklist_items (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    checked INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS digests (
    id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS artifacts (
    key TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

export async function storeFile(dir: string, source: string) {
  if (!fs.statSync(source).isFile()) {
    throw new Error('Artifact source must be a regular file');
  }
  const artifacts = path.join(dir, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const temp = path.join(artifacts, `.${randomUUID()}`);
  try {
    const hash = createHash('sha256');
    const input = fs.createReadStream(source);
    input.on('data', (chunk) => hash.update(chunk));
    await pipeline(input, fs.createWriteStream(temp, { flags: 'wx' }));
    const sha256 = hash.digest('hex');
    // Publish complete bytes before updating the key. Concurrent puts can share a hash.
    const file = path.join(artifacts, sha256);
    fs.renameSync(temp, file);
    return { file, sha256 };
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
