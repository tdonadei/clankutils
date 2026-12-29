import { EXIT_USAGE } from './exit';
import type { ToolContext, ToolMeta, ToolRunResult } from './tool';
import { writeToolFailure, writeToolSuccess } from './tool';

function wantsHelp(args: string[]): boolean {
  return args.some((arg) => arg === '-h' || arg === '--help');
}

export function plannedHelp(meta: ToolMeta): string {
  return `${meta.name}
${meta.summary}

Status: ${meta.status}

Usage:
  clank ${meta.name} [--help] [--json]
  clank-${meta.name} [--help] [--json]
`;
}

export function runPlanned(meta: ToolMeta, args: string[], ctx: ToolContext): ToolRunResult {
  if (wantsHelp(args)) {
    const usage = plannedHelp(meta);
    return writeToolSuccess(ctx, meta.name, { status: meta.status, usage }, usage);
  }
  return writeToolFailure(
    ctx,
    'not_available',
    `${meta.name} is planned and not available yet`,
    'Run clank list to see tool status',
    EXIT_USAGE,
  );
}
