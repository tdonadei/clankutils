import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'eval',
    phase: 3,
    status: 'planned',
    summary: 'Local skill and script regression and benchmark harness against saved fixtures',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
