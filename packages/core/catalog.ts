export type ToolStatus = 'planned' | 'available';

export type ToolMeta = {
  name: string;
  phase: 1 | 2 | 3;
  status: ToolStatus;
  summary: string;
  aliases: string[];
};

export const TOOL_NAMES = [
  'preflight',
  'watch',
  'index',
  'rolodex',
  'board',
  'media',
  'books',
  'sessions',
  'eval',
  'meter',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export const TOOLS: ToolMeta[] = [
  {
    name: 'preflight',
    phase: 1,
    status: 'planned',
    summary: 'DLP secret and PII scan, parallel 404 link check, style and X 280-char lint, image KB and dimension check',
    aliases: [],
  },
  {
    name: 'watch',
    phase: 1,
    status: 'planned',
    summary: 'Local SQLite web, JSON, and RSS diff watcher with --changed-only --json',
    aliases: [],
  },
  {
    name: 'index',
    phase: 1,
    status: 'planned',
    summary: 'Local workspace and PDF FTS5 search with ranked snippets and line numbers',
    aliases: [],
  },
  {
    name: 'rolodex',
    phase: 2,
    status: 'planned',
    summary: 'Local SQLite notebook of people: likes, dislikes, dietary rules, clothing sizes, gift ideas, and trips',
    aliases: [],
  },
  {
    name: 'board',
    phase: 2,
    status: 'planned',
    summary: 'Local SQLite shared-VM team state, checklists, digests, and artifact bus',
    aliases: [],
  },
  {
    name: 'media',
    phase: 2,
    status: 'planned',
    summary: 'Deterministic WebP and resize to a target KB, PDF to PNG, contact sheets, keyframes, HTML to PNG',
    aliases: [],
  },
  {
    name: 'books',
    phase: 3,
    status: 'planned',
    summary: 'Local SQLite finance and receipt warehouse from bank CSVs, PDF statements, and receipts',
    aliases: [],
  },
  {
    name: 'sessions',
    phase: 3,
    status: 'planned',
    summary: 'Persistent VM browser profile login and cookie health checker',
    aliases: [],
  },
  {
    name: 'eval',
    phase: 3,
    status: 'planned',
    summary: 'Local skill and script regression and benchmark harness against saved fixtures',
    aliases: [],
  },
  {
    name: 'meter',
    phase: 3,
    status: 'planned',
    summary: 'Local routine telemetry, no-change rates, script failures, and /workspace disk and cache report',
    aliases: [],
  },
];

export function findTool(name: string): ToolMeta | undefined {
  return TOOLS.find((tool) => tool.name === name || tool.aliases.includes(name));
}

export function isToolName(name: string): boolean {
  return findTool(name) !== undefined;
}
