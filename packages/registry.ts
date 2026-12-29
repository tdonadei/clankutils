import type { ToolModule } from './core/tool';
import { tool as board } from './board/index';
import { tool as books } from './books/index';
import { tool as evalTool } from './eval/index';
import { tool as index } from './index/index';
import { tool as media } from './media/index';
import { tool as meter } from './meter/index';
import { tool as preflight } from './preflight/index';
import { tool as rolodex } from './rolodex/index';
import { tool as sessions } from './sessions/index';
import { tool as watch } from './watch/index';

export const REGISTRY: readonly ToolModule[] = [
  preflight,
  watch,
  index,
  rolodex,
  board,
  media,
  books,
  sessions,
  evalTool,
  meter,
];

export function findToolModule(name: string): ToolModule | undefined {
  return REGISTRY.find((mod) => mod.meta.name === name || mod.meta.aliases.includes(name));
}
