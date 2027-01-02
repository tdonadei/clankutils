import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const EM_DASH = '\u2014';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skipDirs = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const textExt = new Set(['.md', '.ts', '.js', '.mjs', '.cjs', '.json', '.yml', '.yaml', '.sh', '.txt']);
const textNames = new Set(['LICENSE', '.gitignore']);

function walk(dir: string, files: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
      continue;
    }
    if (textExt.has(path.extname(entry.name)) || textNames.has(entry.name)) {
      files.push(full);
    }
  }
}

describe('em-dash policy', () => {
  it('finds zero U+2014 characters in markdown and source files', () => {
    const files: string[] = [];
    walk(root, files);
    expect(files.length).toBeGreaterThan(10);

    const hits: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes(EM_DASH)) {
        hits.push(path.relative(root, file));
      }
    }
    expect(hits).toEqual([]);
  });
});
