#!/usr/bin/env node
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');

const args = process.argv.slice(2);
const home = process.env.HOME;
fs.appendFileSync(join(home, 'calls'), JSON.stringify(args) + '\n');
assert.equal(args[0], 'install');
assert.ok(args.includes('--ignore-scripts'));
assert.ok(args.includes('--@clankutils:registry=https://registry.npmjs.org/'));
assert.ok(args.includes('--global=false'));
assert.ok(args.includes('--no-bin-links'));
assert.ok(args.includes('--prefix'));
assert.equal(args[args.indexOf('--prefix') + 1], process.cwd());
assert.ok(process.cwd().startsWith(home + '/'));
const specs = args.filter(arg => arg.startsWith('@clankutils/'));
assert.equal(specs.length, 1);
const [, name, tool] = /^(@clankutils\/([a-z]+))@\^0\.1\.0$/.exec(specs[0]);
if (tool === 'preflight' || tool === 'watch') {
  console.error('npm error code ' + (tool === 'preflight' ? 'E404' : 'ETARGET'));
  process.exit(1);
}

const dir = join('node_modules', name);
const version = fs.readFileSync(join(home, 'version'), 'utf8');
fs.mkdirSync(join(dir, 'dist'), { recursive: true });
fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({
  name, version, type: 'module', main: './dist/index.js',
  exports: { '.': { import: './dist/index.js' } },
}));
fs.writeFileSync(join(dir, 'dist/index.js'), `
  export const tool = {
    meta: { name: '${tool}', phase: 1, status: 'available', summary: 'test', aliases: [] },
    async run(args, { io, home, json, startedAt }) {
      const data = { args, home };
      const meta = { duration_ms: Date.now() - startedAt };
      io.stdout(json ? JSON.stringify({ ok: true, tool: '${tool}', data, meta }) : 'tool output');
      return { exitCode: args.includes('check') ? 3 : 0 };
    },
  };
  export default tool;
`);
