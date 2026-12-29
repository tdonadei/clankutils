import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EXIT_CHECK, EXIT_OK, EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { check, profiles } from './profiles';

const localHint = 'Use --root for a local user-data directory. ' +
  'Managed or private remote stores are unavailable here, even when signed in.';

const usage = `Check local Chromium and Google Chrome profiles.

  clank sessions list [--root <dir>]... [--json]
  clank sessions check [--root <dir>]... [--profile <name>] [--json]
  clank sessions doctor [--root <dir>]... [--json]

Repeat --root for user-data directories containing Default or "Profile 1".
If none are present, try one level of directories with Default or Local State.
Roots override CLANKUTILS_SESSIONS_ROOT (colon-separated paths). With neither,
search chromium and google-chrome under XDG_CONFIG_HOME or ~/.config.
Custom roots appear as root-1, root-2, etc. --profile matches across roots.
Only explicit roots allow cookie files linked outside the user-data directory.
Cookie expiry never proves login. Remote browser stores are unavailable here.
Exit 3 means no matching profiles or a missing, unreadable, empty or expired store.

JSON data
  list    profiles with browser and name
  check   checked_at and profiles with browser, name, last_write, store, status,
          cookies (sampled, expired, session_only, next_expiry) or null
  doctor  profiles, readable_stores, stale_profiles (counts)
  help    usage

Empty results include roots (browser, reason) and a hint. Reasons are missing,
unreadable, no_profiles and no_match (profile filter).
Completed checks return data even on exit 3. Times are UTC.
`;

function parseArgs(args: string[]) {
  const [command, ...rest] = args.filter(arg => arg !== '--json');
  if (command !== 'list' && command !== 'check' && command !== 'doctor') return;
  let name: string | undefined;
  const roots: string[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    const value = rest[i + 1];
    if (!value || value.startsWith('-')) return;
    if (rest[i] === '--root') roots.push(value);
    else if (rest[i] === '--profile' && command === 'check' && !name) name = value;
    else return;
  }
  const dirs = roots.length ? roots : process.env.CLANKUTILS_SESSIONS_ROOT?.split(path.delimiter) ?? [];
  if (dirs.includes('')) return;
  return { command, name, dirs };
}

function save(home: string, report: unknown) {
  const dir = path.join(home, 'sessions');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('invalid state directory');
  const temp = path.join(dir, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, JSON.stringify(report, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, path.join(dir, 'last-check.json'));
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function describeProfile(profile: ReturnType<typeof check>) {
  const { browser, name, status, store, cookies, last_write } = profile;
  const summary = `${browser}/${name}  ${status}  ${store ?? 'no store'}  last write ${last_write}`;
  if (!cookies) return summary;
  return `${summary}  sampled ${cookies.sampled}  expired ${cookies.expired}` +
    `  session only ${cookies.session_only}  next expiry ${cookies.next_expiry ?? 'none'}`;
}

export const tool: ToolModule = {
  meta: {
    name: 'sessions',
    phase: 3,
    status: 'available',
    summary: 'Check local browser profiles and cookie expiry',
    aliases: [],
  },
  run(args, ctx) {
    if (args.includes('--help') || args.includes('-h')) {
      return writeToolSuccess(ctx, 'sessions', { usage }, usage);
    }
    const options = parseArgs(args);
    if (!options) {
      return writeToolFailure(
        ctx, 'usage', 'Invalid sessions command, arguments or root list', 'Run clank sessions --help', EXIT_USAGE,
      );
    }

    try {
      const { command, name, dirs } = options;
      const { found, roots } = profiles(dirs, name);
      const hint = roots.some(root => root.reason === 'no_match') ? 'Check the --profile name.' : localHint;
      const details = found.length ? {} : { roots, hint };
      const explanation = found.length ? '' : '\n' + [
        ...roots.map(root => `${root.browser}  ${root.reason.replaceAll('_', ' ')}`), hint,
      ].join('\n');
      if (command === 'list') {
        const listed = found.map(({ browser, name }) => ({ browser, name }));
        const lines = found.map(p => `${p.browser}/${p.name}`);
        const human = lines.join('\n') || `No profiles found${explanation}`;
        return writeToolSuccess(ctx, 'sessions', { profiles: listed, ...details }, human);
      }

      const results = found.map(profile => check(profile, ctx.startedAt));
      const stale = results.filter(p => p.status !== 'ok').length;
      if (command === 'doctor') {
        const readable = results.filter(p => p.cookies !== null).length;
        const data = { profiles: results.length, readable_stores: readable, stale_profiles: stale };
        const human = `profiles ${results.length}  readable stores ${readable}  stale profiles ${stale}`;
        writeToolSuccess(ctx, 'sessions', { ...data, ...details }, human + explanation);
      } else {
        const report = { checked_at: new Date(ctx.startedAt).toISOString(), profiles: results, ...details };
        save(ctx.home, report);
        const human = results.map(describeProfile).join('\n') || `No matching profiles${explanation}`;
        writeToolSuccess(ctx, 'sessions', report, human);
      }
      return { exitCode: stale || !results.length ? EXIT_CHECK : EXIT_OK };
    } catch {
      return writeToolFailure(
        ctx, 'runtime', 'Cannot inspect profiles or save report',
        'Check browser configuration and CLANKUTILS_HOME permissions', EXIT_RUNTIME,
      );
    }
  },
};
