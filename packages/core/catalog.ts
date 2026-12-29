import { REGISTRY } from '../registry';
import type { ToolMeta, ToolStatus } from './tool';

export type { ToolMeta, ToolStatus };

export const TOOLS: ToolMeta[] = REGISTRY.map((mod) => mod.meta);

export const TOOL_NAMES: string[] = TOOLS.map((tool) => tool.name);

export type ToolName = (typeof TOOLS)[number]['name'];

export function findTool(name: string): ToolMeta | undefined {
  return TOOLS.find((tool) => tool.name === name || tool.aliases.includes(name));
}

export function isToolName(name: string): boolean {
  return findTool(name) !== undefined;
}
