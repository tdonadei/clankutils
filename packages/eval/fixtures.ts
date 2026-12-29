import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const validName = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;

export type Result = { name: string; ok: boolean; duration_ms: number };

type Fixture = {
  command: string[];
  encoding: 'utf8' | 'base64';
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
};

export class EvalError extends Error {
  constructor(message: string, readonly hint: string) {
    super(message);
  }
}

export function list(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((file) => file.isFile() && file.name.endsWith('.json'))
      .map((file) => file.name.slice(0, -5))
      .filter((name) => validName.test(name))
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function capture(name: string, command: string[]): Fixture {
  const start = performance.now();
  const child = spawnSync(command[0]!, command.slice(1), {
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 * 1024,
  });
  const duration_ms = Math.round(performance.now() - start);
  if (child.error || child.status === null) {
    const reason = (child.error as NodeJS.ErrnoException | undefined)?.code ?? child.signal;
    const hint = reason === 'ENOBUFS' ? 'Reduce command output to 16 MiB' : 'Check the command and PATH';
    throw new EvalError(`cannot capture ${name} (${reason})`, hint);
  }
  const encoding = isUtf8(child.stdout) && isUtf8(child.stderr) ? 'utf8' : 'base64';
  return {
    command,
    encoding,
    stdout: child.stdout.toString(encoding),
    stderr: child.stderr.toString(encoding),
    exit_code: child.status,
    duration_ms,
  };
}

export function record(dir: string, name: string, command: string[]): Result {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fixture = capture(name, command);
  const temp = path.join(dir, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, JSON.stringify(fixture), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, path.join(dir, `${name}.json`));
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return { name, ok: true, duration_ms: fixture.duration_ms };
}

function load(dir: string, name: string): Fixture {
  const file = path.join(dir, `${name}.json`);
  const invalid = new EvalError(`invalid fixture: ${name}`, 'Record the fixture again');
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new EvalError(`fixture not found: ${name}`, 'Run clank eval list');
  }
  const text = fs.readFileSync(file, { encoding: 'utf8', flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
  let fixture: Fixture;
  try {
    fixture = JSON.parse(text);
  } catch {
    throw invalid;
  }
  if (!Array.isArray(fixture?.command) || !fixture.command[0] ||
      !fixture.command.every((arg) => typeof arg === 'string' && !arg.includes('\0')) ||
      !['utf8', 'base64'].includes(fixture.encoding) ||
      typeof fixture.stdout !== 'string' || typeof fixture.stderr !== 'string' ||
      !Number.isInteger(fixture.exit_code) || !Number.isFinite(fixture.duration_ms)) {
    throw invalid;
  }
  return fixture;
}

export function replay(dir: string, name: string): Result {
  const expected = load(dir, name);
  const actual = capture(name, expected.command);
  const ok = actual.exit_code === expected.exit_code && actual.encoding === expected.encoding &&
    actual.stdout === expected.stdout && actual.stderr === expected.stderr;
  return { name, ok, duration_ms: actual.duration_ms };
}
