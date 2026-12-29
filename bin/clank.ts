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
  runDoctor,
  success,
} from '../packages/core/index';

type Io = {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
};

const defaultIo: Io = {
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
};

export function invokedAs(argv1 = process.argv[1] ?? 'clank'): string {
  const base = path.basename(argv1);
  if (base === 'clankutils' || base.startsWith('clankutils.')) {
    return 'clankutils';
  }
  return 'clank';
}

function helpText(bin: string): string {
  return `${bin} ${VERSION}
Local-VM CLI toolkit for AI assistants.

Usage:
  clank [--help] [--version] <command> [options]
  clankutils [--help] [--version] <command> [options]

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

Subtools (planned):
  preflight  watch  index  rolodex  board  media  books  sessions  eval  meter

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

  try {
    if (args.length === 0 || hasFlag(args, ['-h', '--help'])) {
      if (json) {
        writeJson(success('help', { usage: helpText(bin) }, startedAt));
      } else {
        io.stdout(helpText(bin));
      }
      return EXIT_OK;
    }

    if (hasFlag(args, ['-V', '--version'])) {
      if (json) {
        writeJson(success('version', { version: VERSION }, startedAt));
      } else {
        io.stdout(`${VERSION}\n`);
      }
      return EXIT_OK;
    }

    const command = args[0];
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

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  const base = path.basename(entry);
  if (base === 'clank' || base === 'clankutils' || base === 'clank.ts' || base === 'clank.mjs') {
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
  process.exit(code);
}
