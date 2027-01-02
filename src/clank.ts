#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  EXIT_CHECK, EXIT_OK, EXIT_RUNTIME, EXIT_USAGE, exitAfterFlush,
  failure, printJson, resolveHome, runDoctor, success, which, type ExitCode,
} from '@clankutils/core';
import pkg from '../package.json' with { type: 'json' };
import { catalog } from './catalog.js';
import { installed, load, manage } from './tools.js';

const argv = process.argv.slice(2);
const json = argv.includes('--json');
const startedAt = Date.now();
const bin = path.basename(process.argv[1]!) === 'clankutils' ? 'clankutils' : 'clank';
const help = `${bin} ${pkg.version} · local tools for AI agents

Start with clank guide. Run clank doctor and clank catalog, then ask the
user what they need. Explain your picks and get approval before installing.
A fresh CLI includes no tools. You can skip any tool and add it later.

Usage   clank | clankutils <command> [--json]

  guide                Read the agent setup and verification guide
  catalog              Browse all tools offline, with examples and privacy notes
  list                 List installed tools and versions
  doctor               Check Node, SQLite, data home and installed tools' helpers
  install <name>...    Install selected tools from npm (e.g. clank install board)
  install --all        Try every catalog tool, only on explicit request
  update [name...]     Update named tools or all installed tools
  remove <name>...     Remove tool code and keep its data
  <name> [args...]     Run an installed tool. Try clank <name> --help
  -h, --help           Show help
  -V, --version        Print CLI version

Catalog   ${catalog.map(t => t.name).join(', ')}
Data      CLANKUTILS_HOME (default ~/.local/share/clankutils)
Tools     ~/.local/lib/clankutils`;

function ok(command: string, data: unknown, text: string) {
  if (json) printJson(success(command, data, startedAt));
  else console.log(text);
  return EXIT_OK;
}

function fail(code: string, message: string, hint: string, status: ExitCode = EXIT_USAGE, data?: unknown) {
  if (json) printJson({ ...failure(code, message, hint), data });
  else console.error(`${message}\n${hint}`);
  return status;
}

function inventory() {
  return catalog.map(tool => {
    const version = installed(tool)?.version ?? null;
    return { ...tool, installed: version !== null, version };
  });
}

function listInstalled() {
  return inventory().filter(t => t.installed).map(t => ({
    name: t.name, package: t.package, version: t.version, helpers: t.helpers,
  }));
}

function doctor() {
  const tools = listInstalled();
  // Core probes FFmpeg and WeasyPrint by executing them. Only media needs those probes.
  const probeMedia = tools.some(t => t.name === 'media');
  const report = runDoctor(probeMedia ? process.env : { ...process.env, PATH: '' });
  const binaries: Record<string, (typeof report.binaries)[keyof typeof report.binaries]> = {};
  for (const [name, check] of Object.entries(report.binaries)) {
    const affected = tools.filter(t => t.helpers.includes(name)).map(t => t.name);
    if (!affected.length) continue;
    const found = !probeMedia && which(name);
    binaries[name] = found
      ? { ...check, tools: affected, ok: true, path: found, reason: 'found', detail: found }
      : { ...check, tools: affected };
  }
  const data = { ...report, tools, binaries };
  const text = [
    ...(['node', 'sqlite', 'home'] as const).map(key => {
      const check = report[key];
      return `${key}  ${check.ok ? 'ok' : 'fail'}  ${check.detail}`;
    }),
    'tools  ' + (tools.map(t => `${t.name}@${t.version}`).join(', ') || 'none'),
    ...Object.entries(binaries).map(([name, check]) =>
      `${name} (${check.tools.join(', ')})  ${check.ok && check.capability?.ok !== false ? 'ok' : 'optional'}  ${check.detail}`),
    `doctor  ${report.ok ? 'ok' : 'fail'}`,
  ].join('\n');
  return report.ok ? ok('doctor', data, text)
    : fail('check_failed', text, 'Fix Node 24+, node:sqlite or CLANKUTILS_HOME and rerun clank doctor', EXIT_CHECK, data);
}

function change(action: 'install' | 'remove' | 'update', args: string[]) {
  if (action === 'install' && args.length === 1 && args[0] === '--all') {
    args = catalog.map(t => t.name);
  } else if (action === 'update' && !args.length) {
    args = listInstalled().map(t => t.name);
  } else if (!args.length) {
    return fail('usage', 'Specify at least one tool', 'Run clank catalog');
  }

  const tools = [];
  for (const name of new Set(args)) {
    const tool = catalog.find(t => t.name === name);
    if (!tool) return fail('usage', `Unknown tool: ${name}`, 'Use exact names from clank catalog');
    tools.push(tool);
  }
  const results = tools.map(tool => {
    try {
      return manage(action, tool);
    } catch (error) {
      return { name: tool.name, status: 'failed', error: (error as Error).message };
    }
  });
  const text = results.map(r => 'error' in r
    ? `${r.name} failed: ${r.error}`
    : [r.name, r.status, r.version].filter(Boolean).join(' ')).join('\n');
  return results.some(r => r.status === 'failed')
    ? fail(action + '_failed', text, 'Run clank list to check what is installed', EXIT_RUNTIME, { results })
    : ok(action, { results }, text || 'No tools installed');
}

async function main() {
  const [command = '--help', ...args] = argv.filter(arg => arg !== '--json');
  const tool = catalog.find(t => t.name === command);
  if (tool) {
    const mod = await load(tool);
    if (!mod) return fail('not_installed', `${command} is not installed`, `Run clank install ${command}`);
    const raw = argv.slice();
    raw.splice(raw.indexOf(command), 1);
    const result = await mod.run(raw, {
      startedAt, home: resolveHome(), json,
      io: { stdout: text => process.stdout.write(text), stderr: text => process.stderr.write(text) },
    });
    return result.exitCode;
  }

  if (command === 'install' || command === 'remove' || command === 'update') return change(command, args);
  if (args.length) return fail('usage', `unexpected argument: ${args[0]}`, 'Run clank --help');
  switch (command) {
    case '-h': case '--help': return ok('help', { usage: help }, help);
    case '-V': case '--version': return ok('version', { version: pkg.version }, pkg.version);
    case 'guide': {
      const guide = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
      return ok(command, { guide }, guide.trimEnd());
    }
    case 'catalog': {
      const tools = inventory();
      const text = tools.map(t => [
        `${t.name}  ${t.package}  ${t.version ? 'installed ' + t.version : 'not installed'}`, t.summary,
        '  Use when   ' + t.useWhen, '  Skip when  ' + t.skipWhen,
        '  Data       ' + t.data, '  Privacy    ' + t.privacy,
        '  Helpers    ' + (t.helpers.join(', ') || 'none'), ...t.examples.map(s => '  $ ' + s),
      ].join('\n')).join('\n\n');
      return ok(command, { tools }, text);
    }
    case 'list': {
      const tools = listInstalled();
      return ok(command, { tools }, tools.map(t => `${t.name}  ${t.version}`).join('\n') || 'No tools installed');
    }
    case 'doctor': return doctor();
    default: return fail('usage', `unknown command: ${command}`, 'Run clank --help');
  }
}

await exitAfterFlush(await main().catch(error => fail('runtime', error.message, 'Run clank doctor', EXIT_RUNTIME)));
