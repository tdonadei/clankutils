import { isUtf8 } from 'node:buffer';
import { once } from 'node:events';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXIT_CHECK, EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess } from '../core/tool';
import type { ToolModule } from '../core/tool';
import { checkImage, isImage } from './images';
import { checkLinks, extractLinks } from './links';
import { lint, scan, sensitive } from './text';
import type { Finding } from './text';

const usage = [
  'Usage: clank preflight <command> <path> [--json]',
  '       clank-preflight <command> <path> [--json]',
  '  scan     Find possible API keys, tokens, private keys, emails and phones',
  '  links    Check HTTP(S) links in parallel for 404s',
  '  lint     Flag U+2014, trailing whitespace and X drafts over 280 characters',
  '  images   Check PNG, JPEG, GIF and WebP (5000 KB, 4096 px per side)',
  '  all      Run all four checks on a file or directory',
  '',
  'JSON data: {command, files, findings: [{check, file, line?, rule, message}],',
  '            links: [{file, line, url, status}]} (null status if unchecked)',
  'Help data: {usage}. Errors: {ok: false, error: {code, message, hint}}.',
  'Exit: 0 clean, 1 runtime, 2 usage, 3 report with findings.',
].join('\n');

function* filesIn(path: string): Generator<string> {
  const stat = lstatSync(path);
  if (stat.isFile()) {
    yield path;
  } else if (stat.isDirectory()) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      if (entry.isDirectory() || entry.isFile()) yield* filesIn(join(path, entry.name));
    }
  } else {
    throw new Error('Expected a regular file or directory');
  }
}

async function inspect(command: string, path: string) {
  const findings: Finding[] = [];
  const targets: ReturnType<typeof extractLinks> = [];
  let files = 0;
  for (const source of filesIn(path)) {
    const file = sensitive(source) ? '[redacted]' : source;
    if (isImage(source)) {
      if (command === 'images' || command === 'all') {
        files++;
        for (const issue of checkImage(source)) findings.push({ check: 'images', file, ...issue });
      }
      continue;
    }
    if (command === 'images') continue;
    const bytes = readFileSync(source);
    if (bytes.includes(0) || !isUtf8(bytes)) continue;
    files++;
    const lines = bytes.toString('utf8').split(/\r?\n/);
    if (command === 'scan' || command === 'all') {
      for (const issue of scan(file, lines)) findings.push(issue);
    }
    if (command === 'lint' || command === 'all') {
      for (const issue of lint(source, lines)) findings.push({ ...issue, file });
    }
    if (command === 'links' || command === 'all') {
      for (const target of extractLinks(file, lines)) targets.push(target);
    }
  }
  const checked = await checkLinks(targets);
  return { command, files, findings: findings.concat(checked.findings), links: checked.links };
}

function human(report: Awaited<ReturnType<typeof inspect>>) {
  const lines = report.links.map(({ file, line, url, status }) =>
    file + ':' + line + '  ' + (status ?? 'unchecked') + '  ' + url);
  for (const { file, line, rule, message } of report.findings) {
    lines.push(file + (line ? ':' + line : '') + '  ' + rule + '  ' + message);
  }
  lines.push(report.command + '  files ' + report.files + '  findings ' + report.findings.length);
  return lines.join('\n');
}

export const tool: ToolModule = {
  meta: {
    name: 'preflight',
    phase: 1,
    status: 'available',
    summary:
      'DLP secret and PII scan, parallel 404 link check, style and X 280-char lint, image KB and dimension check',
    aliases: [],
  },
  async run(args, ctx) {
    const positional = args.filter((arg) => arg !== '--json');
    if (positional.includes('--help') || positional.includes('-h')) {
      return writeToolSuccess(ctx, tool.meta.name, { usage }, usage);
    }
    const [command, path] = positional;
    if (!command || !['scan', 'links', 'lint', 'images', 'all'].includes(command) ||
        !path || path.startsWith('-') || positional.length !== 2) {
      return writeToolFailure(ctx, 'usage', 'Expected a command and one path', 'Run clank preflight --help', EXIT_USAGE);
    }
    let report;
    try {
      report = await inspect(command, path);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const message = 'Cannot read input' + (code ? ' (' + code + ')' : '');
      return writeToolFailure(ctx, 'runtime', message, 'Check the path and file permissions', EXIT_RUNTIME);
    }
    const result = writeToolSuccess(ctx, tool.meta.name, report, ctx.json ? '' : human(report));
    // The dispatcher exits immediately. Let a large piped report finish first.
    if (process.stdout.writableNeedDrain) await once(process.stdout, 'drain');
    return report.findings.length ? { exitCode: EXIT_CHECK } : result;
  },
};
