import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { which } from '../core/which';

type Target = { id: number; url: string; kind: string };
type Snapshot = { hash: string; body: string; fetched_at: string };
const MAX_BODY_BYTES = 5 * 1024 * 1024;

export class CheckError extends Error {
  hint: string;

  constructor(message: string, hint = 'Check the URL, response and kind with clank watch list') {
    super(message);
    this.hint = hint;
  }
}

function detectKind(contentType: string, body: string): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase();
  if (type === 'application/json' || type.endsWith('+json')) return 'json';
  if (['application/rss+xml', 'application/xml', 'text/xml'].includes(type)) return 'rss';
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html';
  if (/^\s*[\[{]/.test(body)) return 'json';
  if (/^\s*<(\?xml\b|rss\b)/.test(body)) return 'rss';
  return 'html';
}

function validateRss(id: number, body: string) {
  const python = which('python3');
  if (!python) {
    throw new CheckError(`target ${id}: missing RSS parser`, 'Install python3 and add it to PATH');
  }
  // Node has no XML parser. Pass the feed as data only and reject DTDs.
  const script = `
import sys, xml.etree.ElementTree as ET
class Feed(ET.TreeBuilder):
    def doctype(self, *args):
        raise ValueError("DTD")
root = ET.fromstring(sys.stdin.buffer.read().decode("utf-8"), parser=ET.XMLParser(target=Feed()))
sys.exit(root.tag != "rss" or root.find("channel") is None)
`;
  const result = spawnSync(python, ['-I', '-S', '-c', script], {
    input: body, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000,
  });
  if (result.status !== 0) throw new CheckError(`target ${id}: invalid RSS`);
}

async function readBody(response: Response, id: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  // Count bytes after HTTP decompression, even when Content-Length is missing.
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new CheckError(`target ${id}: response exceeds 5 MiB`, 'Watch a smaller response');
    }
    chunks.push(value);
  }
}

async function fetchSnapshot(target: Target): Promise<Snapshot> {
  const { id, url } = target;
  let bytes: Buffer;
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new CheckError(`target ${id}: HTTP ${response.status}`);
    }
    bytes = await readBody(response, id);
  } catch (error) {
    if (error instanceof CheckError) throw error;
    throw new CheckError(`target ${id}: fetch failed`, 'Check the URL and network, then retry');
  }

  let body: string;
  try {
    body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new CheckError(`target ${id}: invalid UTF-8`);
  }
  const kind = target.kind === 'auto' ? detectKind(response.headers.get('content-type') ?? '', body) : target.kind;
  if (kind === 'json') {
    try {
      JSON.parse(body);
    } catch {
      throw new CheckError(`target ${id}: invalid JSON`);
    }
  }
  if (kind === 'rss') validateRss(id, body);
  return { hash: createHash('sha256').update(body).digest('hex'), body, fetched_at: new Date().toISOString() };
}

// Describe the smallest contiguous replacement without printing remote content.
function diffRange(before: string, after: string) {
  const a = Buffer.from(before);
  const b = Buffer.from(after);
  const limit = Math.min(a.length, b.length);
  let start = 0;
  let end = 0;
  while (start < limit && a[start] === b[start]) start++;
  while (end < limit - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { offset_bytes: start, removed_bytes: a.length - start - end, added_bytes: b.length - start - end };
}

export async function check(db: DatabaseSync, changedOnly: boolean) {
  const targets = db.prepare(`
    SELECT id, url, kind, hash AS baseline FROM targets
    LEFT JOIN snapshots ON target_id = id ORDER BY id
  `).all() as (Target & { baseline: string | null })[];

  // Complete every fetch and parse before taking the write lock.
  const fetched = [];
  for (const target of targets) {
    fetched.push({ target, snapshot: await fetchSnapshot(target) });
  }

  const lookup = db.prepare('SELECT hash, body FROM snapshots WHERE target_id = ?');
  const save = db.prepare(`
    INSERT INTO snapshots (target_id, fetched_at, hash, body) VALUES (?, ?, ?, ?)
    ON CONFLICT(target_id) DO UPDATE SET fetched_at = excluded.fetched_at, hash = excluded.hash, body = excluded.body
  `);
  const results = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { target, snapshot } of fetched) {
      const { id, url, baseline } = target;
      const { hash, body, fetched_at } = snapshot;
      const previous = lookup.get(id) as Pick<Snapshot, 'hash' | 'body'> | undefined;
      if ((previous?.hash ?? null) !== baseline && previous?.hash !== hash) {
        throw new CheckError(`target ${id}: concurrent update`, 'Retry clank watch check');
      }
      const status = !previous ? 'new' : previous.hash === hash ? 'unchanged' : 'changed';
      const diff = previous && status === 'changed' ? diffRange(previous.body, body) : undefined;
      if (status !== 'unchanged') save.run(id, fetched_at, hash, body);
      if (!changedOnly || status === 'changed') results.push({ id, url, status, hash, diff });
    }
    db.exec('COMMIT');
    return results;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
