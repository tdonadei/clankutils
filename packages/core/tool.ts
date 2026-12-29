import { success, failure } from './envelope';
import type { ExitCode } from './exit';

export type ToolStatus = 'planned' | 'available';

export type ToolMeta = {
  name: string;
  phase: 1 | 2 | 3;
  status: ToolStatus;
  summary: string;
  aliases: string[];
};

export type ToolIo = {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
};

export type ToolContext = {
  io: ToolIo;
  json: boolean;
  home: string;
  startedAt: number;
};

export type ToolRunResult = {
  exitCode: ExitCode;
};

export type ToolModule = {
  meta: ToolMeta;
  run(args: string[], ctx: ToolContext): ToolRunResult | Promise<ToolRunResult>;
};

export function writeToolSuccess(ctx: ToolContext, tool: string, data: unknown, human: string): ToolRunResult {
  if (ctx.json) {
    ctx.io.stdout(`${JSON.stringify(success(tool, data, ctx.startedAt), null, 2)}\n`);
  } else {
    ctx.io.stdout(human.endsWith('\n') ? human : `${human}\n`);
  }
  return { exitCode: 0 };
}

export function writeToolFailure(
  ctx: ToolContext,
  code: string,
  message: string,
  hint: string,
  exitCode: ExitCode,
): ToolRunResult {
  if (ctx.json) {
    ctx.io.stdout(`${JSON.stringify(failure(code, message, hint), null, 2)}\n`);
  } else {
    ctx.io.stderr(`${message}\n${hint}\n`);
  }
  return { exitCode };
}
