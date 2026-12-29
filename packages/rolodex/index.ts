import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'rolodex',
    phase: 2,
    status: 'planned',
    summary: 'Local SQLite notebook of people: likes, dislikes, dietary rules, clothing sizes, gift ideas, and trips',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
