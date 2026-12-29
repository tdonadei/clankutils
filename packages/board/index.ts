import { once } from 'node:events';
import path from 'node:path';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess } from '../core/tool';
import type { ToolContext, ToolModule } from '../core/tool';
import { openBoard, schema, storeFile } from './store';

const usage = `board
Share checklists, digests and files on this VM.

Usage: clank board <command> [--json] or clank-board <command> [--json]

Command                    JSON data
  status                   { open_items, latest_digest_at, artifact_count }
  checklist add <title>    { id, title, checked }
  checklist check <id>     { id, title, checked }
  checklist list           { items: [{ id, title, checked }] }
  digest write <text>      { digest: { text, created_at } }
  digest latest            { digest: { text, created_at } | null }
  put <key> <path>         { key, path, sha256, updated_at }
  get <key>                { key, path, sha256, updated_at }
  -h, --help               { status, usage }

Use -- before a title or digest starting with a dash. Put --json before --.
Times are UTC. latest_digest_at is null until the first digest.
State: $CLANKUTILS_HOME/board/
`;

function parse(args: string[], literal?: string[]) {
  if (args.length > 3 || args.some((arg) => !arg.trim() || arg.startsWith('-'))) return;
  const [command, arg, value] = args;
  if (literal && (args.length !== 2 || literal.length !== 1)) return;
  const text = literal ? literal[0] : value;
  if (command === 'checklist' && arg === 'add' && text?.trim()) return { command: arg, title: text } as const;
  if (command === 'digest' && arg === 'write' && text?.trim()) return { command: arg, text } as const;
  if (literal) return;

  if (command === 'status' && !arg) return { command } as const;
  if (command === 'put' && arg && value) return { command, key: arg, source: value } as const;
  if (command === 'get' && arg && !value) return { command, key: arg } as const;
  if (command === 'checklist') {
    if (arg === 'list' && !value) return { command: arg } as const;
    if (arg === 'check' && value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))) {
      return { command: arg, id: Number(value) } as const;
    }
  }
  if (command === 'digest' && arg === 'latest' && !value) return { command: arg } as const;
}

function item(row: Record<string, SQLOutputValue>) {
  return { id: row.id, title: row.title, checked: Boolean(row.checked) };
}

function formatItem(entry: ReturnType<typeof item>) {
  return `${entry.id} [${entry.checked ? 'x' : ' '}] ${entry.title}`;
}

async function execute(db: DatabaseSync, dir: string, cmd: NonNullable<ReturnType<typeof parse>>, ctx: ToolContext) {
  const success = (data: unknown, human: string) => writeToolSuccess(ctx, 'board', data, human);
  switch (cmd.command) {
    case 'status': {
      const status = db.prepare(`
        SELECT (SELECT count(*) FROM checklist_items WHERE checked = 0) AS open_items,
               (SELECT created_at FROM digests ORDER BY id DESC LIMIT 1) AS latest_digest_at,
               (SELECT count(*) FROM artifacts) AS artifact_count
      `).get()!;
      return success(status, [
        `Open items: ${status.open_items}`,
        `Latest digest: ${status.latest_digest_at ?? 'none'}`,
        `Artifacts: ${status.artifact_count}`,
      ].join('\n'));
    }
    case 'add':
    case 'check': {
      const row = cmd.command === 'add'
        ? db.prepare('INSERT INTO checklist_items (title) VALUES (?) RETURNING *').get(cmd.title)
        : db.prepare('UPDATE checklist_items SET checked = 1 WHERE id = ? RETURNING *').get(cmd.id);
      if (!row) {
        return writeToolFailure(ctx, 'not_found', 'No such item', 'Run clank board checklist list', EXIT_RUNTIME);
      }
      const entry = item(row);
      return success(entry, formatItem(entry));
    }
    case 'list': {
      const items = db.prepare('SELECT * FROM checklist_items ORDER BY id').all().map(item);
      return success({ items }, items.map(formatItem).join('\n') || 'No items');
    }
    case 'write':
    case 'latest': {
      const digest = cmd.command === 'write'
        ? db.prepare('INSERT INTO digests (text, created_at) VALUES (?, ?) RETURNING text, created_at')
          .get(cmd.text, new Date().toISOString())
        : db.prepare('SELECT text, created_at FROM digests ORDER BY id DESC LIMIT 1').get();
      return success({ digest: digest ?? null }, digest ? String(digest.text) : 'No digest');
    }
    case 'put':
    case 'get': {
      let artifact;
      if (cmd.command === 'put') {
        const { file, sha256 } = await storeFile(dir, cmd.source);
        artifact = db.prepare(`
          INSERT INTO artifacts (key, path, sha256, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            path = excluded.path, sha256 = excluded.sha256, updated_at = excluded.updated_at
          RETURNING *
        `).get(cmd.key, file, sha256, new Date().toISOString());
      } else {
        artifact = db.prepare('SELECT * FROM artifacts WHERE key = ?').get(cmd.key);
      }
      if (!artifact) {
        return writeToolFailure(ctx, 'not_found', 'No such artifact', 'Check the key or run clank board put', EXIT_RUNTIME);
      }
      return success(artifact, `${artifact.path}\t${artifact.sha256}`);
    }
  }
}

export const tool: ToolModule = {
  meta: {
    name: 'board',
    phase: 2,
    status: 'available',
    summary: 'Local SQLite shared-VM team state, checklists, digests, and artifact bus',
    aliases: [],
  },
  async run(args, ctx) {
    const separator = args.indexOf('--');
    const literal = separator < 0 ? undefined : args.slice(separator + 1);
    if (separator >= 0) {
      args = args.slice(0, separator);
      // The dispatcher also sees a literal "--json" after the separator.
      ctx = { ...ctx, json: args.includes('--json') };
    }
    if (args.includes('--help') || args.includes('-h')) {
      return writeToolSuccess(ctx, 'board', { status: tool.meta.status, usage }, usage);
    }
    const cmd = parse(args.filter((arg) => arg !== '--json'), literal);
    if (!cmd) {
      return writeToolFailure(ctx, 'usage', 'Invalid board command or arguments', 'Run clank board --help', EXIT_USAGE);
    }
    const dir = path.join(ctx.home, 'board');
    try {
      const db = await openBoard(dir);
      try {
        db.exec(schema);
        return await execute(db, dir, cmd, ctx);
      } finally {
        db.close();
        // The dispatcher exits as soon as run resolves. Let large piped responses finish.
        if (process.stdout.writableNeedDrain) await once(process.stdout, 'drain');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return writeToolFailure(ctx, 'runtime', message, 'Check file paths and CLANKUTILS_HOME permissions', EXIT_RUNTIME);
    }
  },
};
