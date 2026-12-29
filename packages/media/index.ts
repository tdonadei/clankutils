import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'media',
    phase: 2,
    status: 'planned',
    summary: 'Deterministic WebP and resize to a target KB, PDF to PNG, contact sheets, keyframes, HTML to PNG',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
