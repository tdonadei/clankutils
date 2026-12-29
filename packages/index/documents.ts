import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { which } from '../core/which';

const source = new Set([
  'c', 'cc', 'cpp', 'cs', 'css', 'go', 'h', 'hpp', 'html', 'java', 'js', 'jsx', 'mjs', 'cjs',
  'kt', 'lua', 'php', 'py', 'rb', 'rs', 'sh', 'sql', 'swift', 'ts', 'tsx', 'mts', 'cts', 'vue',
]);
const text = new Set(['txt', 'text', 'rst', 'csv', 'json', 'jsonl', 'toml', 'xml', 'yaml', 'yml']);

function kind(name: string) {
  const ext = path.extname(name).slice(1).toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['md', 'markdown', 'mdx'].includes(ext)) return 'markdown';
  if (source.has(ext) || name === 'Makefile' || name === 'Dockerfile') return 'source';
  if (text.has(ext) || name === 'README' || name === 'LICENSE') return 'text';
}

function* files(dir: string, home: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (file !== home && entry.name !== '.git' && entry.name !== 'node_modules') {
        yield* files(file, home);
      }
    } else if (entry.isFile()) {
      yield file;
    }
  }
}

type Skip = { path: string; reason: string; hint: string };

export function build(db: DatabaseSync, root: string, home: string) {
  const pdf = which('pdftotext');
  const skipped: Skip[] = [];
  let indexed = 0;
  const insert = db.prepare('INSERT INTO documents(path, kind, body, mtime) VALUES (?, ?, ?, ?)');
  const prefix = path.join(root, path.sep);
  db.exec('BEGIN IMMEDIATE');
  try {
    // Match the directory boundary literally, including roots containing SQL wildcards.
    const underRoot = 'substr(path, 1, length(?)) = ?';
    const unseenPdfs = new Map<string, number>();
    if (!pdf) {
      const previous = db.prepare(`SELECT path, rowid FROM documents WHERE ${underRoot} AND kind = 'pdf'`);
      for (const row of previous.iterate(prefix, prefix)) unseenPdfs.set(String(row.path), Number(row.rowid));
    }
    db.prepare(`DELETE FROM documents WHERE ${underRoot} AND (? OR kind != 'pdf')`)
      .run(prefix, prefix, pdf ? 1 : 0);
    for (const file of files(root, home)) {
      const type = kind(path.basename(file));
      if (!type) continue;
      let body: string;
      if (type === 'pdf') {
        if (!pdf) {
          const reason = unseenPdfs.delete(file)
            ? 'pdftotext not found, kept previous text (may be stale)'
            : 'pdftotext not found';
          skipped.push({ path: file, reason, hint: 'Install poppler-utils and rebuild' });
          continue;
        }
        const result = spawnSync(pdf, ['-enc', 'UTF-8', file, '-'], {
          encoding: 'utf8', timeout: 30_000, maxBuffer: 32 * 1024 * 1024,
        });
        if (result.error || result.status !== 0) {
          skipped.push({ path: file, reason: 'pdftotext failed', hint: 'Check the PDF with pdftotext and rebuild' });
          continue;
        }
        body = result.stdout;
      } else {
        const bytes = fs.readFileSync(file);
        if (bytes.includes(0) || !isUtf8(bytes)) continue;
        body = bytes.toString('utf8');
      }
      insert.run(file, type, body.replace(/\r\n?/g, '\n'), fs.statSync(file).mtimeMs);
      indexed++;
    }
    const remove = db.prepare('DELETE FROM documents WHERE rowid = ?');
    for (const id of unseenPdfs.values()) remove.run(id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { root, indexed, skipped_count: skipped.length, skipped };
}

export function search(db: DatabaseSync, query: string, limit: number) {
  // A quoted FTS phrase keeps punctuation and operator words out of the query syntax.
  const phrase = `"${query.replaceAll('"', '""')}"`;
  const marker = randomUUID();
  const term = query.trim().toLowerCase();
  db.function('path_boost', (value) => {
    const file = String(value).toLowerCase();
    const { base, name } = path.parse(file);
    if (term === name || term === base) return 2;
    return file.includes(term) ? 1 : 0;
  });
  // Bound negative BM25 scores to (-1, 0) so each path tier keeps its BM25 order.
  const rows = db.prepare(`
    SELECT path, rank / (1 - rank) - path_boost(path) AS score, highlight(documents, 2, ?, '') AS marked
    FROM documents WHERE documents MATCH ? ORDER BY score, path LIMIT ?
  `).iterate(marker, phrase, limit);
  const hits = [];
  for (const row of rows) {
    // Use the tokenizer's actual match for both the line and the excerpt, even after accent folding.
    const marked = String(row.marked);
    const offset = marked.indexOf(marker);
    const line = marked.slice(0, offset).split('\n').length;
    const snippet = marked.slice(Math.max(0, offset - 60)).replaceAll(marker, '').slice(0, 180).trim();
    hits.push({ path: row.path, line, rank: row.score, snippet });
  }
  return hits;
}
