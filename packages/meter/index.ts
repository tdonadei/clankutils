import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'meter',
    phase: 3,
    status: 'planned',
    summary: 'Local routine telemetry, no-change rates, script failures, and /workspace disk and cache report',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
