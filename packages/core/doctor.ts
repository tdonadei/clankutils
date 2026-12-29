import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { REQUIRED_NODE_MAJOR } from './version';
import { homeWritable, resolveHome } from './home';
import { sqliteAvailable } from './sqlite';
import { which } from './which';

const helpers = {
  pdftotext: { tools: ['index', 'books'], hint: 'Install poppler-utils for index and books PDFs' },
  pdftoppm: { tools: ['media'], hint: 'Install poppler-utils for media pdf-png and html-png' },
  cwebp: { tools: [], hint: 'No tool needs cwebp. media webp uses FFmpeg with libwebp' },
  ffmpeg: { tools: ['media'], hint: 'Install FFmpeg for media resize, sheet and keyframes. Include libwebp for media webp' },
  weasyprint: { tools: ['media'], hint: 'Install WeasyPrint with --allowed-protocols for media html-png' },
  python3: { tools: ['watch'], hint: 'Install Python 3 for watch check on RSS feeds' },
} as const;

type Binary = keyof typeof helpers;
export const OPTIONAL_BINARIES = Object.keys(helpers) as Binary[];

export type CheckResult = {
  ok: boolean;
  required: boolean;
  detail: string;
};

type BinaryCheck = CheckResult & {
  path: string | null;
  reason: 'found' | 'missing';
  tools: readonly string[];
  capability?: { name: string; ok: boolean; reason: 'found' | 'missing' | 'probe_failed' };
};

export type DoctorReport = {
  ok: boolean;
  node: CheckResult & { version: string; required_major: number };
  sqlite: CheckResult;
  home: CheckResult & { path: string };
  binaries: Record<Binary, BinaryCheck>;
};

export function nodeMajor(version = process.versions.node): number {
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  return Number.isFinite(major) ? major : 0;
}

function checkBinary(name: Binary, env: NodeJS.ProcessEnv): BinaryCheck {
  const { tools, hint } = helpers[name];
  const found = which(name, env) ?? null;
  const check: BinaryCheck = {
    ok: found !== null,
    required: false,
    path: found,
    reason: found ? 'found' : 'missing',
    tools,
    detail: found ?? `${name} not found on PATH. ${hint}`,
  };
  if (!found || (name !== 'ffmpeg' && name !== 'weasyprint')) return check;

  // Match the encoder column only. The libwebp_anim description also mentions libwebp.
  const [feature, args, pattern] = name === 'ffmpeg'
    ? ['libwebp', ['-hide_banner', '-encoders'], /^\s*V\S*\s+libwebp(?:\s|$)/m] as const
    : ['--allowed-protocols', ['--help'], /(?:^|[\s\[])--allowed-protocols(?:[\s=\]]|$)/] as const;
  const result = spawnSync(path.resolve(found), args, {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 3000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024,
  });
  const reason = result.error || result.status !== 0 ? 'probe_failed'
    : pattern.test(result.stdout) ? 'found' : 'missing';
  check.capability = { name: feature, ok: reason === 'found', reason };
  check.detail += ` (${feature} ${reason === 'probe_failed' ? 'probe failed' : reason})`;
  if (!check.capability.ok) check.detail += `. ${hint}`;
  return check;
}

export function runDoctor(env: NodeJS.ProcessEnv = process.env): DoctorReport {
  const version = process.versions.node;
  const major = nodeMajor(version);
  const nodeOk = major >= REQUIRED_NODE_MAJOR;
  const sqliteOk = sqliteAvailable();
  const homePath = resolveHome(env);
  const homeOk = homeWritable(homePath);

  const binaries = {} as DoctorReport['binaries'];
  for (const name of OPTIONAL_BINARIES) {
    binaries[name] = checkBinary(name, env);
  }

  const ok = nodeOk && sqliteOk && homeOk;
  return {
    ok,
    node: {
      ok: nodeOk,
      required: true,
      version,
      required_major: REQUIRED_NODE_MAJOR,
      detail: nodeOk ? `Node ${version}` : `Node ${version} is below ${REQUIRED_NODE_MAJOR}`,
    },
    sqlite: {
      ok: sqliteOk,
      required: true,
      detail: sqliteOk ? 'node:sqlite available' : 'node:sqlite unavailable',
    },
    home: {
      ok: homeOk,
      required: true,
      path: homePath,
      detail: homeOk ? homePath : `cannot write ${homePath}`,
    },
    binaries,
  };
}
