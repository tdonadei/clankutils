import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';
import { lookupText, matcher } from './search';

export class NotFound extends Error {}

export type Edit = {
  kind: 'person' | 'like' | 'dislike' | 'rule' | 'size' | 'gift' | 'trip';
  action: 'add' | 'update' | 'delete';
  name: string;
  value: string;
  next: string;
  size: string | null;
};

export async function openNotebook(home: string): Promise<DatabaseSync> {
  // Concurrent first opens can hit SQLITE_BUSY while enabling WAL, before busy_timeout is set.
  const path = join(home, 'rolodex', 'rolodex.db');
  const deadline = Date.now() + DEFAULT_BUSY_TIMEOUT_MS;
  for (let wait = 10; ; wait *= 2) {
    try {
      return openSqlite(path);
    } catch (error) {
      if (!(error instanceof Error && 'errcode' in error && error.errcode === 5)) throw error;
      const left = deadline - Date.now();
      if (left <= 0) throw error;
      await delay(Math.min(wait, left));
    }
  }
}

// The CLI addresses people by name. Keep all their entries together on rename or delete.
const owner = 'person TEXT NOT NULL REFERENCES people(name) ON UPDATE CASCADE ON DELETE CASCADE';
const entry = `${owner}, value TEXT NOT NULL, PRIMARY KEY (person, value)`;

export function initialize(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS people (name TEXT PRIMARY KEY NOT NULL);
    CREATE TABLE IF NOT EXISTS likes (
      ${owner}, value TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (person, value)
    );
    CREATE TABLE IF NOT EXISTS rules (${entry});
    CREATE TABLE IF NOT EXISTS sizes (
      ${owner}, item TEXT NOT NULL, size TEXT NOT NULL, PRIMARY KEY (person, item)
    );
    CREATE TABLE IF NOT EXISTS gifts (
      ${owner}, value TEXT NOT NULL, size TEXT, PRIMARY KEY (person, value)
    );
    CREATE TABLE IF NOT EXISTS trips (${entry});
  `);
}

export function list(db: DatabaseSync) {
  return db.prepare('SELECT name FROM people ORDER BY name').all() as { name: string }[];
}

function requirePerson(db: DatabaseSync, name: string) {
  if (!db.prepare('SELECT 1 FROM people WHERE name = ?').get(name)) {
    throw new NotFound('person not found');
  }
}

export function show(db: DatabaseSync, name: string) {
  requirePerson(db, name);
  const values = (sql: string) => db.prepare(sql).all(name).map((row) => String(row.value));
  return {
    name,
    likes: values("SELECT value FROM likes WHERE person = ? AND kind = 'like' ORDER BY value"),
    dislikes: values("SELECT value FROM likes WHERE person = ? AND kind = 'dislike' ORDER BY value"),
    rules: values('SELECT value FROM rules WHERE person = ? ORDER BY value'),
    sizes: db.prepare('SELECT item, size FROM sizes WHERE person = ? ORDER BY item').all(name),
    gifts: db.prepare('SELECT value AS item, size FROM gifts WHERE person = ? ORDER BY value').all(name),
    trips: values('SELECT value FROM trips WHERE person = ? ORDER BY value'),
  };
}

const fields = `
  SELECT name, 'name' AS field, name AS value FROM people
  UNION ALL SELECT person, kind || 's', value FROM likes
  UNION ALL SELECT person, 'rules', value FROM rules
  UNION ALL SELECT person, 'sizes.item', item FROM sizes
  UNION ALL SELECT person, 'sizes.size', size FROM sizes
  UNION ALL SELECT person, 'gifts.item', value FROM gifts
  UNION ALL SELECT person, 'gifts.size', size FROM gifts WHERE size IS NOT NULL
  UNION ALL SELECT person, 'trips', value FROM trips
`;

export function query(db: DatabaseSync, text: string, limit = -1) {
  const needle = lookupText(text);
  db.function('matches', (value) => Number(typeof value === 'string' && lookupText(value).includes(needle)));
  const rows = db.prepare(`SELECT DISTINCT name FROM (${fields}) WHERE matches(value) ORDER BY name LIMIT ?`).all(limit);
  return rows.map((row) => show(db, String(row.name)));
}

type Field = { name: string; field: string; value: string };

export function fuzzyQuery(db: DatabaseSync, text: string, limit?: number) {
  const match = matcher(text);
  const best = new Map<string, Field & { score: number; type: string }>();
  // Keep the first field on a tie. Stable score sorting preserves name order.
  const rows = db.prepare(`${fields} ORDER BY name, field, value`).iterate() as Iterable<Field>;
  for (const row of rows) {
    const hit = match(row.value);
    if (hit && hit.score > (best.get(row.name)?.score ?? 0)) {
      best.set(row.name, { ...row, ...hit });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

export function edit(db: DatabaseSync, { kind, action, name, value, next, size }: Edit) {
  if (kind === 'person' && action === 'add') {
    db.prepare('INSERT INTO people (name) VALUES (?) ON CONFLICT DO NOTHING').run(name);
    return name;
  }

  requirePerson(db, name);
  if (kind === 'person') {
    if (action === 'delete') {
      db.prepare('DELETE FROM people WHERE name = ?').run(name);
    } else {
      db.prepare('UPDATE people SET name = ? WHERE name = ?').run(value, name);
      return value;
    }
  } else if (kind === 'like' || kind === 'dislike') {
    db.prepare(`
      INSERT INTO likes (person, value, kind) VALUES (?, ?, ?)
      ON CONFLICT (person, value) DO UPDATE SET kind = excluded.kind
    `).run(name, value, kind);
  } else if (kind === 'size') {
    db.prepare(`
      INSERT INTO sizes (person, item, size) VALUES (?, ?, ?)
      ON CONFLICT (person, item) DO UPDATE SET size = excluded.size
    `).run(name, value, next);
  } else if (kind === 'gift' && action === 'add') {
    db.prepare(`
      INSERT INTO gifts (person, value, size) VALUES (?, ?, ?)
      ON CONFLICT (person, value) DO UPDATE SET size = coalesce(excluded.size, gifts.size)
    `).run(name, value, size);
  } else {
    const table = { rule: 'rules', trip: 'trips', gift: 'gifts' }[kind];
    const where = 'WHERE person = ? AND value = ?';
    if (action === 'add') {
      db.prepare(`INSERT INTO ${table} (person, value) VALUES (?, ?) ON CONFLICT DO NOTHING`).run(name, value);
      return name;
    }
    let result;
    if (action === 'delete') {
      result = db.prepare(`DELETE FROM ${table} ${where}`).run(name, value);
    } else if (size !== null) {
      result = db.prepare(`UPDATE gifts SET value = ?, size = ? ${where}`).run(next, size, name, value);
    } else {
      result = db.prepare(`UPDATE ${table} SET value = ? ${where}`).run(next, name, value);
    }
    if (!result.changes) throw new NotFound(`${kind} not found`);
  }
  return name;
}
