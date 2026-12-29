import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'board',
    phase: 2,
    status: 'planned',
    summary: 'Local SQLite shared-VM team state, checklists, digests, and artifact bus',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
