import type { DatabaseSync } from 'node:sqlite';
import { EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { edit, fuzzyQuery, initialize, list, NotFound, openNotebook, query, show, type Edit } from './notebook';

const help = `rolodex
Keep a local notebook about people.

Usage
  clank rolodex <command> [--json]
  clank-rolodex <command> [--json]

Commands
  person add <name>
  person list
  person update <person> <new-name>
  person delete <person>
  show <person>
  like add <person> <text>
  dislike add <person> <text>
  rule add <person> <rule>
  rule update <person> <rule> <new-rule>
  rule delete <person> <rule>
  size add <person> <item> <size>
  gift add <person> <item> [--size <size>]
  gift update <person> <item> <new-item> [--size <size>]
  gift delete <person> <item>
  trip add <person> <name>
  trip update <person> <name> <new-name>
  trip delete <person> <name>
  query <text> [--fuzzy] [--limit <n>]
  -h, --help

Use exact names and entry text for edits. Deleting a person removes their entries.
Query matches a literal substring in any field, ignoring case.
  --fuzzy      Show each person's best match. Rank exact (3), joined tokens (2),
               then one typo (1) in a word of at least five letters.
               Join adjacent words across spaces or hyphens. Break ties by name.
  --limit <n>  Return at most n people. Use a positive integer.

--json data
  person list  { people: [{ name }] }
  show         { person: Notebook }
  query        { people: [Notebook] }
  query --fuzzy { people: [{ name, field, value, type, score }] }
  writes       { person: { name } }
  help         { usage }
  Notebook     { name, likes: [string], dislikes: [string], rules: [string],
                 sizes: [{ item, size }], gifts: [{ item, size }], trips: [string] }
  Names, items and sizes are strings. A gift without a recorded size has size null.
  Unranked results sort by name or text. Empty lists are [].
`;

class Usage extends Error {}

type Command = Edit | { kind: 'list' } | { kind: 'show'; value: string }
  | { kind: 'query'; value: string; fuzzy: boolean; limit: number | undefined };

function parse(argv: string[]): Command {
  const args = argv.filter((arg) => arg !== '--json').map((arg) => arg.trim());
  if (args.some((arg) => !arg)) throw new Usage('expected non-empty arguments');
  const [kind, action] = args;
  if (kind === 'query') {
    let limit: number | undefined;
    const index = args.indexOf('--limit');
    if (index !== -1) {
      const raw = args.splice(index, 2)[1] ?? '';
      limit = Number(raw);
      if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(limit)) throw new Usage('expected a positive limit');
    }
    const fuzzy = args.indexOf('--fuzzy');
    if (fuzzy !== -1) args.splice(fuzzy, 1);
    const value = args[1];
    if (args.length !== 2 || !value || value.startsWith('-')) throw new Usage('invalid query arguments');
    return { kind, value, fuzzy: fuzzy !== -1, limit };
  }
  let size = null;
  if (kind === 'gift' && (action === 'add' || action === 'update') && args.at(-2) === '--size') {
    size = args.splice(-2)[1]!;
    if (size.startsWith('-')) throw new Usage('expected a size');
  }
  if (args.some((arg) => arg.startsWith('-'))) throw new Usage('unexpected option');
  if (args.length === 2 && action) {
    if (kind === 'person' && action === 'list') return { kind: 'list' };
    if (kind === 'show') return { kind, value: action };
  }
  if (action !== 'add' && action !== 'update' && action !== 'delete') throw new Usage('invalid command or arguments');
  if (kind === 'person' || kind === 'rule' || kind === 'trip' || kind === 'gift') {
    const count = (kind === 'person' ? 3 : 4) + (action === 'update' ? 1 : 0);
    if (args.length !== count) throw new Usage(`invalid arguments for ${kind} ${action}`);
  } else if (action === 'add' && (kind === 'like' || kind === 'dislike' || kind === 'size')) {
    if (args.length !== (kind === 'size' ? 5 : 4)) throw new Usage(`invalid arguments for ${kind} add`);
  } else {
    throw new Usage('unknown command');
  }
  return { kind, action, name: args[2]!, value: args[3] ?? '', next: args[4] ?? '', size };
}

function format(person: ReturnType<typeof show>): string {
  const items = (rows: typeof person.gifts) =>
    rows.map(({ item, size }) => size ? `${item} (${size})` : item).join(', ');
  return [
    person.name,
    `  likes: ${person.likes.join(', ')}`,
    `  dislikes: ${person.dislikes.join(', ')}`,
    `  rules: ${person.rules.join(', ')}`,
    `  sizes: ${items(person.sizes)}`,
    `  gifts: ${items(person.gifts)}`,
    `  trips: ${person.trips.join(', ')}`,
  ].join('\n');
}

function execute(db: DatabaseSync, command: Command) {
  if ('action' in command) {
    const name = edit(db, command);
    return { data: { person: { name } }, human: name };
  }
  if (command.kind === 'list') {
    const people = list(db);
    return { data: { people }, human: people.map((person) => person.name).join('\n') };
  }
  if (command.kind === 'show') {
    const person = show(db, command.value);
    return { data: { person }, human: format(person) };
  }
  if (command.fuzzy) {
    const people = fuzzyQuery(db, command.value, command.limit);
    const human = people.map(({ name, field, value, type, score }) =>
      `${name} [${type} ${score}] ${field}: ${value}`).join('\n');
    return { data: { people }, human };
  }
  const people = query(db, command.value, command.limit);
  return { data: { people }, human: people.map(format).join('\n\n') };
}

export const tool: ToolModule = {
  meta: {
    name: 'rolodex',
    phase: 2,
    status: 'available',
    summary: 'Local SQLite notebook of people: likes, dislikes, dietary rules, clothing sizes, gift ideas, and trips',
    aliases: [],
  },
  async run(args, ctx) {
    if (args.includes('--help') || args.includes('-h')) {
      return writeToolSuccess(ctx, tool.meta.name, { usage: help }, help);
    }
    const hint = 'Run clank rolodex --help';
    let db: DatabaseSync | undefined;
    try {
      const command = parse(args);
      db = await openNotebook(ctx.home);
      initialize(db);
      db.exec('action' in command ? 'BEGIN IMMEDIATE' : 'BEGIN');
      const { data, human } = execute(db, command);
      db.exec('COMMIT');
      return writeToolSuccess(ctx, tool.meta.name, data, human);
    } catch (error) {
      if (error instanceof Usage) return writeToolFailure(ctx, 'usage', error.message, hint, EXIT_USAGE);
      if (error instanceof NotFound) return writeToolFailure(ctx, 'not_found', error.message, hint, EXIT_RUNTIME);
      // SQLITE_CONSTRAINT_PRIMARYKEY on a rename leaves both original entries intact.
      if (error instanceof Error && 'errcode' in error && error.errcode === 1555) {
        return writeToolFailure(ctx, 'conflict', 'entry already exists', hint, EXIT_RUNTIME);
      }
      return writeToolFailure(
        ctx, 'runtime', 'cannot access rolodex database', 'Check CLANKUTILS_HOME and run clank doctor', EXIT_RUNTIME,
      );
    } finally {
      db?.close();
    }
  },
};
