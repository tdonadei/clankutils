import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, matchesGlob, relative, resolve } from 'node:path';

const skipDirs = new Set(['node_modules', 'dist', 'build', 'coverage', 'out', 'target', '.next', '.nuxt']);
type Rule = { dir: string; pattern: string; anchored: boolean; dirsOnly: boolean; include: boolean };

// Git wildcards match leading dots. Mask dots with a character no filename can contain.
function maskDots(value: string) {
  return value.replaceAll('.', '\0');
}

function rulesIn(dir: string): Rule[] {
  const file = join(dir, '.gitignore');
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return [];
  const rules: Rule[] = [];
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line || line.startsWith('#')) continue;
    const glob = line.replace(/^!/, '').replace(/^\\([#!])/, '$1').replace(/\/$/, '');
    if (!glob) continue;
    rules.push({
      dir, pattern: maskDots(glob.replace(/^\//, '')), anchored: glob.includes('/'),
      dirsOnly: line.endsWith('/'), include: line.startsWith('!'),
    });
  }
  return rules;
}

function inheritedRules(path: string): Rule[] {
  const parents: string[] = [];
  for (let dir = resolve(path); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return parents.reverse().flatMap(rulesIn);
    if (dirname(dir) === dir) return [];
    parents.push(dirname(dir));
  }
}

function* walk(dir: string, inherited: Rule[]): Generator<string> {
  const rules = inherited.concat(rulesIn(dir));
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isFile()) continue;
    if (entry.name === '.git' || (entry.isDirectory() && skipDirs.has(entry.name))) continue;
    const path = join(dir, entry.name);
    const rule = rules.findLast(r => (!r.dirsOnly || entry.isDirectory()) &&
      matchesGlob(maskDots(r.anchored ? relative(r.dir, path) : entry.name), r.pattern));
    if (rule && !rule.include) continue;
    if (entry.isDirectory()) yield* walk(path, rules);
    else yield path;
  }
}

export function* filesIn(path: string): Generator<string> {
  const stat = lstatSync(path);
  if (stat.isFile()) yield path;
  else if (stat.isDirectory()) yield* walk(path, inheritedRules(path));
  else throw new Error('Expected a regular file or directory');
}
