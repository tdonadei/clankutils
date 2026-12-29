import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openSqlite } from '../core/sqlite';

type Profile = { browser: string; name: string; dir: string; automaticRoot: string | undefined };

function searchRoots(dirs: string[]) {
  if (!dirs.length) {
    const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return ['chromium', 'google-chrome'].map(browser => ({ browser, root: path.join(config, browser) }));
  }
  const roots = new Set(dirs.map(dir =>
    path.resolve(dir.startsWith('~/') ? path.join(os.homedir(), dir.slice(2)) : dir),
  ));
  // Root paths and basenames can contain private identifiers.
  return Array.from(roots, (root, i) => ({ browser: `root-${i + 1}`, root }));
}

function lstat(file: string) {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

function directories(root: string) {
  // Listing a directory alone does not guarantee access to its children.
  fs.accessSync(root, fs.constants.X_OK);
  return fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
}

function isProfile(name: string) {
  return /^(Default|Profile [0-9]+)$/.test(name);
}

function scanRoot(root: string, selected: Set<string>) {
  let children: string[];
  try {
    const info = lstat(root);
    if (!info) return 'missing';
    if (!info.isDirectory()) return 'unreadable';
    children = directories(root);
  } catch {
    return 'unreadable';
  }
  const direct = children.filter(isProfile);
  const groups = direct.length ? [{ root, names: direct }] : [];

  // Only try one level of real directories. Explicit children keep their own labels.
  let reason = 'no_profiles';
  for (const child of children) {
    const dir = path.join(root, child);
    if (selected.has(dir)) continue;
    try {
      if (!lstat(path.join(dir, 'Default'))?.isDirectory() &&
          !lstat(path.join(dir, 'Local State'))?.isFile()) continue;
      const names = directories(dir).filter(isProfile);
      if (names.length) groups.push({ root: dir, names });
    } catch {
      reason = 'unreadable';
    }
  }
  return groups.length ? groups : reason;
}

export function profiles(dirs: string[], filter?: string) {
  const selected = searchRoots(dirs);
  const paths = new Set(selected.map(entry => entry.root));
  const found: Profile[] = [];
  const roots: { browser: string; reason: string }[] = [];
  for (const { root, browser } of selected) {
    const groups = scanRoot(root, paths);
    if (typeof groups === 'string') {
      roots.push({ browser, reason: groups });
      continue;
    }
    const before = found.length;
    const automaticRoot = dirs.length ? undefined : root;
    let childNumber = 1;
    for (const group of groups) {
      const label = group.root === root || groups.length === 1 ? browser : `${browser}.${childNumber++}`;
      for (const name of group.names) {
        if (filter && name !== filter) continue;
        found.push({ browser: label, name, dir: path.join(group.root, name), automaticRoot });
      }
    }
    if (found.length === before) roots.push({ browser, reason: 'no_match' });
  }
  return { found, roots };
}

// Chromium stores microseconds since 1601-01-01, beyond Number's safe integer range.
const epochMs = 11644473600000n;

function sample(file: string, now: number) {
  // Apply the core pragmas only to our connection, never to the browser's database.
  const db = openSqlite(':memory:');
  try {
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF');
    const uri = pathToFileURL(file);
    uri.searchParams.set('mode', 'ro');
    // Avoid creating WAL sidecars for an idle store. Live journals require SQLite locking.
    const wal = lstat(file + '-wal');
    const journal = lstat(file + '-journal');
    if ([wal, journal, lstat(file + '-shm')].some(entry => entry && !entry.isFile())) {
      throw new Error('invalid journal');
    }
    if (!wal && !journal) uri.searchParams.set('immutable', '1');
    db.prepare('ATTACH DATABASE ? AS browser').run(uri.href);

    // Prefer usable rows so a run of old cookies cannot mark a live store expired.
    const cutoff = (BigInt(now) + epochMs) * 1000n;
    const query = db.prepare(`
      SELECT expires_utc FROM browser.cookies
      ORDER BY CASE WHEN expires_utc > ? THEN 0 WHEN expires_utc = 0 THEN 1 ELSE 2 END, expires_utc
      LIMIT 100
    `);
    query.setReadBigInts(true);
    const rows = query.all(cutoff);
    let expired = 0;
    let sessionOnly = 0;
    let next: bigint | undefined;
    for (const { expires_utc: expiry } of rows) {
      if (typeof expiry !== 'bigint') throw new Error('invalid expiry');
      if (expiry === 0n) sessionOnly++;
      else if (expiry <= cutoff) expired++;
      else next ??= expiry;
    }
    return {
      sampled: rows.length,
      expired,
      session_only: sessionOnly,
      next_expiry: next === undefined ? null : new Date(Number(next / 1000n - epochMs)).toISOString(),
    };
  } finally {
    db.close();
  }
}

export function check({ browser, name, dir, automaticRoot }: Profile, now: number) {
  let lastWrite = fs.lstatSync(dir).mtimeMs;
  let store: string | null = null;
  let cookies: ReturnType<typeof sample> | null = null;
  let status = 'missing';
  try {
    lastWrite = Math.max(lastWrite, lstat(path.join(dir, 'Preferences'))?.mtimeMs ?? 0);
    const network = lstat(path.join(dir, 'Network'));
    if (network && !network.isDirectory()) throw new Error('invalid Network directory');
    for (const location of ['Network/Cookies', 'Cookies']) {
      let file = path.join(dir, location);
      const entry = lstat(file);
      if (!entry) continue;
      store = location;
      if (entry.isSymbolicLink()) {
        // Resolve only the store so SQLite journal checks use the target directory.
        file = fs.realpathSync.native(file);
        if (automaticRoot && !file.startsWith(fs.realpathSync.native(automaticRoot) + path.sep)) {
          throw new Error('external store');
        }
      }
      const info = fs.statSync(file);
      if (!info.isFile()) throw new Error('invalid store');
      lastWrite = Math.max(lastWrite, info.mtimeMs, lstat(file + '-wal')?.mtimeMs ?? 0);
      cookies = sample(file, now);
      status = cookies.sampled === 0 ? 'empty' : cookies.expired === cookies.sampled ? 'expired' : 'ok';
      break;
    }
  } catch {
    // Do not echo SQLite diagnostics, paths, or profile content.
    status = 'unreadable';
  }
  return { browser, name, last_write: new Date(lastWrite).toISOString(), store, status, cookies };
}
