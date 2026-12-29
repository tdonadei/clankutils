import { runPlanned } from '../core/planned';
import type { ToolModule } from '../core/tool';

export const tool: ToolModule = {
  meta: {
    name: 'preflight',
    phase: 1,
    status: 'planned',
    summary:
      'DLP secret and PII scan, parallel 404 link check, style and X 280-char lint, image KB and dimension check',
    aliases: [],
  },
  run: (args, ctx) => runPlanned(tool.meta, args, ctx),
};
