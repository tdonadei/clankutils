import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { invokedAs, main } from '../bin/clank';
import { TOOLS } from '../packages/core/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LARGE_JSON_BYTES = 512 * 1024;

const firstPlannedTool = TOOLS.find((tool) => tool.status === 'planned');

const temps: string[] = [];
const previousHome = process.env.CLANKUTILS_HOME;

afterEach(() => {
  vi.unstubAllEnvs();
  if (previousHome === undefined) {
    delete process.env.CLANKUTILS_HOME;
  } else {
    process.env.CLANKUTILS_HOME = previousHome;
  }
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clank-home-'));
  temps.push(dir);
  process.env.CLANKUTILS_HOME = dir;
  return dir;
}

function fakePath(scripts: Record<string, string>): string {
  const dir = tempHome();
  vi.stubEnv('PATH', dir);
  for (const [name, script] of Object.entries(scripts)) {
    fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  }
  return dir;
}

async function run(args: string[], bin = 'clank') {
  tempHome();
  let stdout = '';
  let stderr = '';
  const status = await main(
    args,
    {
      stdout: (text) => {
        stdout += text;
      },
      stderr: (text) => {
        stderr += text;
      },
    },
    bin,
  );
  return { status, stdout, stderr };
}

async function buildFixture(): Promise<string> {
  const outfile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clank-flush-')), 'large-json-exit.mjs');
  temps.push(path.dirname(outfile));
  await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['tests/fixtures/large-json-exit.ts'],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    logLevel: 'silent',
  });
  return outfile;
}

function collect(stream: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('error', reject);
    stream.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
  });
}

async function spawnCli(
  script: string,
  env: NodeJS.ProcessEnv,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Delay the reader so a pipe fills. Node's default drain can otherwise
  // hide truncation when process.exit drops buffered writes.
  const reader = spawn(
    process.execPath,
    ['-e', 'setTimeout(() => { process.stdin.pipe(process.stdout); }, 200);'],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );
  child.stdout.pipe(reader.stdin);
  const stdoutPromise = collect(reader.stdout);
  const stderrPromise = collect(child.stderr);
  const status = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  await new Promise<number | null>((resolve, reject) => {
    reader.on('error', reject);
    reader.on('close', resolve);
  });
  return {
    status,
    stdout: await stdoutPromise,
    stderr: await stderrPromise,
  };
}

describe('clank CLI', () => {
  it('prints help for --help', async () => {
    const result = await run(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('clank');
    expect(result.stdout).toContain('clankutils');
    expect(result.stdout).toContain('list');
    expect(result.stdout).toContain('doctor');
    expect(result.stdout).toContain('CLANKUTILS_HOME');
    for (const tool of TOOLS) {
      expect(result.stdout).toContain(tool.name);
      expect(result.stdout).toContain(tool.status);
    }
  });

  it('prints help for clankutils --help', async () => {
    const result = await run(['--help'], 'clankutils');
    expect(result.status).toBe(0);
    expect(result.stdout.startsWith('clankutils ')).toBe(true);
  });

  it('prints the version', async () => {
    const result = await run(['--version']);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('0.1.0');
  });

  it('lists tools as JSON', async () => {
    const result = await run(['list', '--json']);
    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout) as {
      ok: boolean;
      tool: string;
      data: { tools: Array<{ name: string; status: string }> };
      meta: { duration_ms: number };
    };
    expect(payload.ok).toBe(true);
    expect(payload.tool).toBe('list');
    expect(payload.data.tools).toEqual(TOOLS);
    expect(payload.data.tools.every((tool) => tool.status === 'planned' || tool.status === 'available')).toBe(
      true,
    );
    expect(typeof payload.meta.duration_ms).toBe('number');
  });

  it('reports missing helpers and affected tools without failing doctor', async () => {
    fakePath({});
    const result = await run(['doctor', '--json']);
    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout) as {
      ok: boolean;
      tool: string;
      data: {
        ok: boolean;
        node: { ok: boolean };
        sqlite: { ok: boolean };
        home: { ok: boolean; path: string };
        binaries: Record<string, { required: boolean }>;
      };
      meta: { duration_ms: number };
    };
    expect(payload.ok).toBe(true);
    expect(payload.tool).toBe('doctor');
    expect(payload.data.ok).toBe(true);
    expect(payload.data.node.ok).toBe(true);
    expect(payload.data.sqlite.ok).toBe(true);
    expect(payload.data.home.ok).toBe(true);
    expect(payload.data.home.path).toBe(process.env.CLANKUTILS_HOME);
    const missing = { ok: false, required: false, path: null, reason: 'missing' };
    expect(payload.data.binaries).toMatchObject({
      pdftotext: { ...missing, tools: ['index', 'books'], detail: expect.stringContaining('poppler-utils') },
      pdftoppm: { ...missing, tools: ['media'], detail: expect.stringContaining('html-png') },
      cwebp: { ...missing, tools: [], detail: expect.stringContaining('libwebp') },
      ffmpeg: { ...missing, tools: ['media'], detail: expect.stringContaining('libwebp') },
      weasyprint: { ...missing, tools: ['media'], detail: expect.stringContaining('--allowed-protocols') },
      python3: { ...missing, tools: ['watch'], detail: expect.stringContaining('RSS') },
    });
  });

  it('recognizes WebP without cwebp and checks WeasyPrint protocol support', async () => {
    const dir = fakePath({
      pdftotext: 'exit 0',
      pdftoppm: 'exit 0',
      python3: 'exit 0',
      ffmpeg: '[ "$*" = "-hide_banner -encoders" ] && echo " V....D libwebp WebP image"',
      weasyprint: '[ "$*" = "--help" ] && echo "  --allowed-protocols PROTOCOLS"',
    });
    const result = await run(['doctor', '--json']);
    expect(result.status).toBe(0);
    const { binaries } = JSON.parse(result.stdout).data;
    for (const name of ['pdftotext', 'pdftoppm', 'python3', 'ffmpeg', 'weasyprint']) {
      expect(binaries[name]).toMatchObject({ ok: true, reason: 'found', path: path.join(dir, name) });
    }
    expect(binaries.cwebp.ok).toBe(false);
    expect(binaries.ffmpeg.capability).toMatchObject({ name: 'libwebp', ok: true });
    expect(binaries.weasyprint.capability).toMatchObject({ name: '--allowed-protocols', ok: true });
  });

  it('distinguishes missing features from a failed probe and keeps doctor usable', async () => {
    fakePath({
      ffmpeg: 'echo " V....D libwebp_anim libwebp WebP image"',
      weasyprint: 'echo "unsupported"',
    });
    const result = await run(['doctor', '--json']);
    expect(result.status).toBe(0);
    const { binaries } = JSON.parse(result.stdout).data;
    for (const name of ['ffmpeg', 'weasyprint']) {
      expect(binaries[name]).toMatchObject({ ok: true, capability: { ok: false, reason: 'missing' } });
    }
    fakePath({ ffmpeg: 'echo " V....D libwebp WebP image"\nexit 1' });
    const failed = await run(['doctor', '--json']);
    expect(failed.status).toBe(0);
    expect(JSON.parse(failed.stdout).data.binaries.ffmpeg.capability).toMatchObject({ ok: false, reason: 'probe_failed' });
  });

  it('rejects unknown commands with exit 2', async () => {
    const result = await run(['nope']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unknown command: nope');
  });

  it.skipIf(!firstPlannedTool)(
    'dispatches a planned stub with exit 2 and a JSON failure envelope',
    async () => {
      const tool = firstPlannedTool!;
      const result = await run([tool.name, '--json']);
      expect(result.status).toBe(2);
      const payload = JSON.parse(result.stdout) as {
        ok: boolean;
        error: { code: string; message: string; hint: string };
      };
      expect(payload.ok).toBe(false);
      expect(payload.error.code).toBe('not_available');
      expect(payload.error.message).toContain('planned');
      expect(payload.error.message).toContain(tool.name);
      expect(payload.error.hint.length).toBeGreaterThan(0);
    },
  );

  it.skipIf(!firstPlannedTool)('delegates clank <tool> --help to the tool', async () => {
    const tool = firstPlannedTool!;
    const result = await run([tool.name, '--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(tool.name);
    expect(result.stdout).toContain(`Status: ${tool.status}`);
  });

  it.skipIf(!firstPlannedTool)('dispatches when invoked as clank-<tool>', async () => {
    const tool = firstPlannedTool!;
    expect(invokedAs(`/tmp/clank-${tool.name}`)).toBe(`clank-${tool.name}`);
    const result = await run(['--json'], `clank-${tool.name}`);
    expect(result.status).toBe(2);
    const payload = JSON.parse(result.stdout) as {
      ok: boolean;
      error: { code: string; message: string; hint: string };
    };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe('not_available');
    expect(payload.error.message).toContain(tool.name);
  });

  it('flushes piped JSON larger than 64 KiB and keeps the exit code', async () => {
    const script = await buildFixture();
    const result = await spawnCli(script, process.env);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(Buffer.byteLength(result.stdout, 'utf8')).toBeGreaterThan(64 * 1024);
    const payload = JSON.parse(result.stdout) as {
      ok: boolean;
      tool: string;
      data: { pad: string };
    };
    expect(payload.ok).toBe(true);
    expect(payload.tool).toBe('flush');
    expect(payload.data.pad).toHaveLength(LARGE_JSON_BYTES);
  }, 10_000);
});
