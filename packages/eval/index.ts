import path from 'node:path';
import { EXIT_CHECK, EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess } from '../core/tool';
import type { ToolModule } from '../core/tool';
import { EvalError, list, record, replay, validName } from './fixtures';
import { saveRun } from './history';

const usage = `eval
Record and replay trusted local commands.

  clank eval list [--json]                         List fixture names
  clank eval record <name> [--json] -- <command...> Save or replace a fixture
  clank eval run <name> [--json]                   Compare stdout, stderr and exit code
  clank eval run --all [--json]                    Replay all fixtures in name order

Use ASCII letters, digits, dots, dashes and underscores. Start with a letter or digit.
Arguments after -- go directly to the child. Timing does not affect the result.

JSON payloads
  list       { cases: string[] }
  record/run { name, ok, duration_ms }
  run --all  { cases: [{ name, ok, duration_ms }] }
  --help     { usage }
Exit 0 on success, 1 on runtime error, 2 on usage error, 3 on mismatch.
For a completed replay, check each case's ok field for its verdict.
`;

export const tool: ToolModule = {
  meta: {
    name: 'eval',
    phase: 3,
    status: 'available',
    summary: 'Local skill and script regression and benchmark harness against saved fixtures',
    aliases: [],
  },
  async run(args, ctx) {
    const separator = args.indexOf('--');
    const options = separator === -1 ? args : args.slice(0, separator);
    const command = separator === -1 ? [] : args.slice(separator + 1);
    // The dispatcher also sees --json inside a child command.
    if (command.includes('--json') && !options.includes('--json')) ctx = { ...ctx, json: false };
    if (options.includes('--help') || options.includes('-h')) {
      return writeToolSuccess(ctx, 'eval', { usage }, usage);
    }
    const positional = options.filter((arg) => arg !== '--json');
    const [action, name = ''] = positional;
    const root = path.join(ctx.home, 'eval');
    const dir = path.join(root, 'fixtures');
    try {
      if (action === 'list' && positional.length === 1 && separator === -1) {
        const cases = list(dir);
        return writeToolSuccess(ctx, 'eval', { cases }, cases.join('\n') || 'No fixtures');
      }
      if (action === 'record' && positional.length === 2 && validName.test(name) && command[0]) {
        const result = record(dir, name, command);
        return writeToolSuccess(ctx, 'eval', result, `recorded ${name} ${result.duration_ms} ms`);
      }
      const all = name === '--all';
      if (action === 'run' && positional.length === 2 && separator === -1 && (all || validName.test(name))) {
        const cases = (all ? list(dir) : [name]).map((key) => replay(dir, key));
        await saveRun(path.join(root, 'eval.db'), ctx.startedAt, cases);
        const lines = cases.map((c) => `${c.ok ? 'pass' : 'fail'} ${c.name} ${c.duration_ms} ms`);
        const result = writeToolSuccess(ctx, 'eval', all ? { cases } : cases[0], lines.join('\n') || 'No fixtures');
        return cases.every((c) => c.ok) ? result : { exitCode: EXIT_CHECK };
      }
      return writeToolFailure(ctx, 'usage', 'invalid eval arguments', 'Run clank eval --help', EXIT_USAGE);
    } catch (error) {
      const problem = error instanceof EvalError
        ? error
        : new EvalError('cannot access eval state', 'Check CLANKUTILS_HOME and file permissions');
      return writeToolFailure(ctx, 'runtime', problem.message, problem.hint, EXIT_RUNTIME);
    }
  },
};
