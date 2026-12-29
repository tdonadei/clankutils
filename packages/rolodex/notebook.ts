import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_BUSY_TIMEOUT_MS, openSqlite } from '../core/sqlite';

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

export function query(db: DatabaseSync, text: string) {
  // Literal Unicode substring search. UNION returns each matching name once.
  const needle = text.toUpperCase();
  db.function('matches', (value) => Number(typeof value === 'string' && value.toUpperCase().includes(needle)));
  const rows = db.prepare(`
    SELECT name FROM people WHERE matches(name)
    UNION SELECT person FROM likes WHERE matches(value)
    UNION SELECT person FROM rules WHERE matches(value)
    UNION SELECT person FROM sizes WHERE matches(item) OR matches(size)
    UNION SELECT person FROM gifts WHERE matches(value) OR matches(size)
    UNION SELECT person FROM trips WHERE matches(value)
    ORDER BY name
  `).all();
  return rows.map((row) => show(db, String(row.name)));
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
