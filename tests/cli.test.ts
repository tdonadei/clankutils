import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { invokedAs, main } from '../bin/clank';
import { TOOLS } from '../packages/core/index';

const firstPlannedTool = TOOLS.find((tool) => tool.status === 'planned');

const temps: string[] = [];
const previousHome = process.env.CLANKUTILS_HOME;

afterEach(() => {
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

  it('runs doctor as JSON', async () => {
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
    expect(payload.data.binaries.pdftotext?.required).toBe(false);
    expect(payload.data.binaries.cwebp?.required).toBe(false);
    expect(payload.data.binaries.ffmpeg?.required).toBe(false);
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
});
