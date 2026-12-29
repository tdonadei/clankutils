import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'books',
    phase: 3,
    status: 'planned',
    summary: 'Local SQLite finance and receipt warehouse from bank CSVs, PDF statements, and receipts',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
