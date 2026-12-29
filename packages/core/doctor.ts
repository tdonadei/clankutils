import { REQUIRED_NODE_MAJOR } from './version';
import { homeWritable, resolveHome } from './home';
import { sqliteAvailable } from './sqlite';
import { which } from './which';

export const OPTIONAL_BINARIES = ['pdftotext', 'cwebp', 'ffmpeg'] as const;

export type CheckResult = {
  ok: boolean;
  required: boolean;
  detail: string;
};

export type DoctorReport = {
  ok: boolean;
  node: CheckResult & { version: string; required_major: number };
  sqlite: CheckResult;
  home: CheckResult & { path: string };
  binaries: Record<(typeof OPTIONAL_BINARIES)[number], CheckResult & { path: string | null }>;
};

export function nodeMajor(version = process.versions.node): number {
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  return Number.isFinite(major) ? major : 0;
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
    const found = which(name, env) ?? null;
    binaries[name] = {
      ok: found !== null,
      required: false,
      detail: found ? found : `${name} not found on PATH`,
      path: found,
    };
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
