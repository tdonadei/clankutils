import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'watch',
    phase: 1,
    status: 'planned',
    summary: 'Local SQLite web, JSON, and RSS diff watcher with --changed-only --json',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
