import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXIT_CHECK,
  EXIT_OK,
  EXIT_RUNTIME,
  EXIT_USAGE,
  TOOLS,
  VERSION,
  failure,
  findToolModule,
  resolveHome,
  runDoctor,
  success,
} from '../packages/core/index';
import type { ToolIo, ToolModule } from '../packages/core/index';

type Io = ToolIo;

const defaultIo: Io = {
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
};

function stripExt(base: string): string {
  return base.replace(/\.(mjs|cjs|js|ts)$/i, '');
}

export function invokedAs(argv1 = process.argv[1] ?? 'clank'): string {
  const base = stripExt(path.basename(argv1));
  if (base === 'clankutils') {
    return 'clankutils';
  }
  if (base.startsWith('clank-')) {
    const tool = findToolModule(base.slice('clank-'.length));
    if (tool) {
      return `clank-${tool.meta.name}`;
    }
  }
  return 'clank';
}

function selectedTool(bin: string): ToolModule | undefined {
  if (!bin.startsWith('clank-')) {
    return undefined;
  }
  return findToolModule(bin.slice('clank-'.length));
}

function dropFirst(argv: string[], value: string): string[] {
  const idx = argv.indexOf(value);
  if (idx < 0) {
    return argv.slice();
  }
  return argv.slice(0, idx).concat(argv.slice(idx + 1));
}

function helpText(bin: string): string {
  const subtools = TOOLS.map((tool) => {
    const name = tool.name.padEnd(10, ' ');
    const status = tool.status.padEnd(9, ' ');
    return `  ${name} ${status} ${tool.summary}`;
  }).join('\n');
  return `${bin} ${VERSION}
Local-VM CLI toolkit for AI assistants.

Usage:
  clank [--help] [--version] <command> [options]
  clankutils [--help] [--version] <command> [options]
  clank-<tool> [options]

Commands:
  list      List planned and available tools
  doctor    Check Node, node:sqlite, CLANKUTILS_HOME, and optional binaries

Options:
  --json       Write the uniform JSON envelope
  -h, --help   Show help
  -V, --version
               Show version

State:
  CLANKUTILS_HOME   default ~/.local/share/clankutils

Subtools:
${subtools}

Install:
  ./scripts/install.sh
  ./scripts/install.sh --only <tool>
`;
}

function hasFlag(args: string[], names: string[]): boolean {
  return args.some((arg) => names.includes(arg));
}

function unknownFlags(args: string[], allowed: string[]): string[] {
  return args.filter((arg) => arg.startsWith('-') && !allowed.includes(arg));
}

function listHuman(): string {
  const lines = ['NAME       PHASE  STATUS    SUMMARY'];
  for (const tool of TOOLS) {
    const name = tool.name.padEnd(10, ' ');
    const phase = String(tool.phase).padEnd(5, ' ');
    const status = tool.status.padEnd(8, ' ');
    lines.push(`${name} ${phase}  ${status}  ${tool.summary}`);
  }
  return `${lines.join('\n')}\n`;
}

function doctorHuman(report: ReturnType<typeof runDoctor>): string {
  const mark = (ok: boolean) => (ok ? 'ok' : 'fail');
  const lines = [
    `node     ${mark(report.node.ok)}  ${report.node.detail}`,
    `sqlite   ${mark(report.sqlite.ok)}  ${report.sqlite.detail}`,
    `home     ${mark(report.home.ok)}  ${report.home.detail}`,
  ];
  for (const [name, check] of Object.entries(report.binaries)) {
    lines.push(`${name.padEnd(8, ' ')} ${check.ok ? 'ok' : 'skip'}  ${check.detail}`);
  }
  lines.push(report.ok ? 'doctor   ok' : 'doctor   fail');
  return `${lines.join('\n')}\n`;
}

async function dispatchTool(
  mod: ToolModule,
  args: string[],
  io: Io,
  json: boolean,
  startedAt: number,
): Promise<number> {
  const result = await mod.run(args, {
    io,
    json,
    home: resolveHome(),
    startedAt,
  });
  return result.exitCode;
}

export async function main(argv = process.argv.slice(2), io: Io = defaultIo, bin = invokedAs()): Promise<number> {
  const startedAt = Date.now();
  const json = hasFlag(argv, ['--json']);
  const args = argv.filter((arg) => arg !== '--json');

  const writeJson = (value: unknown): void => {
    io.stdout(`${JSON.stringify(value, null, 2)}\n`);
  };

  const writeFail = (code: string, message: string, hint: string, exitCode: number): number => {
    if (json) {
      writeJson(failure(code, message, hint));
    } else {
      io.stderr(`${message}\n${hint}\n`);
    }
    return exitCode;
  };

  const writeVersion = (): number => {
    if (json) {
      writeJson(success('version', { version: VERSION }, startedAt));
    } else {
      io.stdout(`${VERSION}\n`);
    }
    return EXIT_OK;
  };

  try {
    if (process.env.CLANKUTILS_TEST_LARGE_JSON === '1') {
      const pad = 'x'.repeat(512 * 1024);
      if (json) {
        writeJson(success('flush', { pad }, startedAt));
      } else {
        io.stdout(`${pad}\n`);
      }
      return EXIT_OK;
    }

    const preselected = selectedTool(bin);
    if (preselected) {
      if (args.length > 0 && args.every((arg) => arg === '-V' || arg === '--version')) {
        return writeVersion();
      }
      return dispatchTool(preselected, argv, io, json, startedAt);
    }

    const command = args[0];
    const tool = command === undefined ? undefined : findToolModule(command);
    if (tool && command !== undefined) {
      return dispatchTool(tool, dropFirst(argv, command), io, json, startedAt);
    }

    if (args.length === 0 || hasFlag(args, ['-h', '--help'])) {
      if (json) {
        writeJson(success('help', { usage: helpText(bin) }, startedAt));
      } else {
        io.stdout(helpText(bin));
      }
      return EXIT_OK;
    }

    if (hasFlag(args, ['-V', '--version'])) {
      return writeVersion();
    }

    const rest = args.slice(1);
    const extra = unknownFlags(rest, []);
    if (extra.length > 0) {
      return writeFail('usage', `unknown option: ${extra[0]}`, `Run ${bin} --help`, EXIT_USAGE);
    }
    if (rest.length > 0) {
      return writeFail('usage', `unexpected argument: ${rest[0]}`, `Run ${bin} --help`, EXIT_USAGE);
    }

    if (command === 'list') {
      if (json) {
        writeJson(success('list', { tools: TOOLS }, startedAt));
      } else {
        io.stdout(listHuman());
      }
      return EXIT_OK;
    }

    if (command === 'doctor') {
      const report = runDoctor();
      if (json) {
        if (report.ok) {
          writeJson(success('doctor', report, startedAt));
        } else {
          writeJson(
            failure('check_failed', 'doctor found a required check failure', 'Fix Node, node:sqlite, or CLANKUTILS_HOME'),
          );
        }
      } else if (report.ok) {
        io.stdout(doctorHuman(report));
      } else {
        io.stderr(doctorHuman(report));
      }
      return report.ok ? EXIT_OK : EXIT_CHECK;
    }

    if (command?.startsWith('-')) {
      return writeFail('usage', `unknown option: ${command}`, `Run ${bin} --help`, EXIT_USAGE);
    }

    return writeFail('usage', `unknown command: ${command}`, `Run ${bin} --help`, EXIT_USAGE);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return writeFail('runtime', message, `Run ${bin} doctor`, EXIT_RUNTIME);
  }
}

function flushStream(stream: NodeJS.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.write('', (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function flushStdio(): Promise<void> {
  await Promise.all([flushStream(process.stdout), flushStream(process.stderr)]);
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  const base = stripExt(path.basename(entry));
  if (base === 'clank' || base === 'clankutils') {
    return true;
  }
  if (base.startsWith('clank-') && findToolModule(base.slice('clank-'.length))) {
    return true;
  }
  try {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  const code = await main();
  await flushStdio();
  process.exit(code);
}
