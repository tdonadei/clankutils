import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'index',
    phase: 1,
    status: 'planned',
    summary: 'Local workspace and PDF FTS5 search with ranked snippets and line numbers',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
