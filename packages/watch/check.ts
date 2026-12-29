import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { which } from '../core/which';
import { diffRange } from './diff';
import { visibleText } from './html';

type Target = { id: number; url: string; kind: string };
type Snapshot = { hash: string; body: string; fetched_at: string; kind: string };
const CONCURRENCY = 4;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

class CheckError extends Error {
  code: string;
  hint: string;

  constructor(code: string, message: string, hint = 'Check the URL, response and kind with clank watch list') {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

function detectKind(contentType: string, body: string): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase();
  if (type === 'application/json' || type.endsWith('+json')) return 'json';
  if (['application/rss+xml', 'application/xml', 'text/xml'].includes(type)) return 'rss';
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html';
  if (type === 'text/plain') return 'text';
  if (/^\s*[\[{]/.test(body)) return 'json';
  if (/^\s*<(\?xml\b|rss\b)/.test(body)) return 'rss';
  return /^\s*<[a-z!]/i.test(body) ? 'html' : 'text';
}

function validateRss(body: string) {
  const python = which('python3');
  if (!python) {
    throw new CheckError('missing_parser', 'missing RSS parser', 'Install python3 and add it to PATH');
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
  if (result.status !== 0) throw new CheckError('invalid_rss', 'invalid RSS');
}

async function readBody(response: Response): Promise<Buffer> {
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
      throw new CheckError('too_large', 'response exceeds 5 MiB', 'Watch a smaller response');
    }
    chunks.push(value);
  }
}

async function fetchSnapshot(target: Target): Promise<Snapshot> {
  const { url } = target;
  let bytes: Buffer;
  let response: Response;
  const signal = AbortSignal.timeout(10_000);
  try {
    response = await fetch(url, { signal });
    if (!response.ok) {
      await response.body?.cancel();
      throw new CheckError('http', `HTTP ${response.status}`);
    }
    bytes = await readBody(response);
  } catch (error) {
    if (error instanceof CheckError) throw error;
    if (signal.aborted) throw new CheckError('timeout', 'timed out after 10 seconds');
    throw new CheckError('fetch_failed', 'fetch failed', 'Check the URL and network, then retry');
  }

  let body: string;
  try {
    body = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new CheckError('invalid_utf8', 'invalid UTF-8');
  }
  const kind = target.kind === 'auto' ? detectKind(response.headers.get('content-type') ?? '', body) : target.kind;
  if (kind === 'json') {
    try {
      JSON.parse(body.replace(/^\uFEFF/, ''));
    } catch {
      throw new CheckError('invalid_json', 'invalid JSON');
    }
  }
  if (kind === 'rss') validateRss(body);
  if (kind === 'html') body = visibleText(body);
  return { kind, hash: createHash('sha256').update(body).digest('hex'), body, fetched_at: new Date().toISOString() };
}

export async function check(db: DatabaseSync) {
  const targets = db.prepare(`
    SELECT id, url, kind, hash AS baseline FROM targets
    LEFT JOIN snapshots ON target_id = id ORDER BY id
  `).all() as (Target & { baseline: string | null })[];

  // Share the queue, keeping target order and all network I/O outside the write lock.
  const pending = targets.entries();
  const fetched: (Snapshot | CheckError)[] = [];
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
    for (const [index, target] of pending) {
      try {
        fetched[index] = await fetchSnapshot(target);
      } catch (error) {
        if (!(error instanceof CheckError)) throw error;
        fetched[index] = error;
      }
    }
  }));

  db.exec('BEGIN IMMEDIATE');
  try {
    // Legacy snapshots contain raw HTML. Upgrade each on its next successful check.
    if (!db.prepare("SELECT 1 FROM pragma_table_info('snapshots') WHERE name = 'snapshot_kind'").get()) {
      db.exec('ALTER TABLE snapshots ADD COLUMN snapshot_kind TEXT');
    }
    const lookup = db.prepare(`
      SELECT s.hash, s.body, s.snapshot_kind FROM targets t
      LEFT JOIN snapshots s ON s.target_id = t.id WHERE t.id = ?
    `);
    const save = db.prepare(`
      INSERT INTO snapshots (target_id, fetched_at, hash, body, snapshot_kind) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(target_id) DO UPDATE SET fetched_at = excluded.fetched_at,
        hash = excluded.hash, body = excluded.body, snapshot_kind = excluded.snapshot_kind
    `);
    const results = targets.map(({ id, url, baseline }, index) => {
      const failure = ({ code, message, hint }: CheckError) =>
        ({ id, url, status: 'error' as const, error: { code, message, hint } });
      const snapshot = fetched[index]!;
      if (snapshot instanceof CheckError) return failure(snapshot);
      const { hash, body, kind, fetched_at } = snapshot;
      const previous = lookup.get(id);
      if (!previous || (previous.hash !== baseline && previous.hash !== hash)) {
        return failure(new CheckError('concurrent_update', 'concurrent update', 'Retry clank watch check'));
      }
      if (previous.hash === hash && previous.snapshot_kind !== null) return { id, url, status: 'unchanged' as const, hash };

      save.run(id, fetched_at, hash, body, kind);
      if (previous.hash === null) return { id, url, status: 'new' as const, hash };
      let before = previous.body as string;
      if (previous.snapshot_kind === null && kind === 'html') before = visibleText(before);
      if (before === body) return { id, url, status: 'unchanged' as const, hash };
      return { id, url, status: 'changed' as const, hash, diff: diffRange(before, body) };
    });
    db.exec('COMMIT');
    return results;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
