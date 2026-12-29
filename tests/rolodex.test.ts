import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

const root = mkdtempSync(join(tmpdir(), 'clank-rolodex-'));
const cli = join(root, 'clank.mjs');
let home: string;

// npm test runs before the shared build. Exercise the real dispatcher in a private bundle.
beforeAll(async () => {
  await build({ entryPoints: ['bin/clank.ts'], outfile: cli, bundle: true, platform: 'node', format: 'esm', target: 'node24' });
});
beforeEach(() => {
  home = mkdtempSync(join(root, 'home-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, 'rolodex', ...args], {
    env: { ...process.env, CLANKUTILS_HOME: home },
    encoding: 'utf8',
  });
}

function json(...args: string[]) {
  const result = run(...args, '--json');
  expect(result.status, result.stdout + result.stderr).toBe(0);
  const payload = JSON.parse(result.stdout);
  expect(payload).toEqual({
    ok: true, tool: 'rolodex', data: expect.any(Object), meta: { duration_ms: expect.any(Number) },
  });
  return payload.data;
}

function failure(status: number, code: string, ...args: string[]) {
  const result = run('--json', ...args);
  expect(result.status, result.stdout + result.stderr).toBe(status);
  expect(JSON.parse(result.stdout)).toEqual({
    ok: false, error: { code, message: expect.stringMatching(/\S/), hint: expect.stringMatching(/\S/) },
  });
}

const empty = { likes: [], dislikes: [], rules: [], sizes: [], gifts: [], trips: [] };

it('documents commands and JSON fields without opening the database', () => {
  writeFileSync(join(home, 'rolodex'), 'blocked');
  const { usage } = json('--help');
  expect(run('-h').stdout.trim()).toBe(usage.trim());
  for (const command of [
    'person list', 'show', 'query', '--fuzzy', '--limit', 'gift add', '--size', 'people', ...Object.keys(empty),
  ]) {
    expect(usage).toContain(command);
  }
  failure(2, 'usage', 'bad');
  failure(1, 'runtime', 'person', 'list');
});

it('lists people once in name order, renames them and deletes their notebook', () => {
  expect(json('person', 'list')).toEqual({ people: [] });
  json('person', 'add', 'Zed');
  json('person', 'add', 'Ada Lovelace');
  json('person', 'add', 'Ada Lovelace');
  expect(json('person', 'list')).toEqual({ people: [{ name: 'Ada Lovelace' }, { name: 'Zed' }] });
  json('rule', 'add', 'Zed', 'no dairy');
  json('person', 'update', 'Zed', 'Zee');
  failure(1, 'not_found', 'show', 'Zed');
  expect(json('show', 'Zee')).toEqual({ person: { ...empty, name: 'Zee', rules: ['no dairy'] } });
  failure(1, 'conflict', 'person', 'update', 'Zee', 'Ada Lovelace');
  json('person', 'delete', 'Zee');
  expect(json('person', 'list')).toEqual({ people: [{ name: 'Ada Lovelace' }] });
  json('person', 'add', 'Zee');
  expect(json('show', 'Zee')).toEqual({ person: { ...empty, name: 'Zee' } });
});

it('persists every field and finds complete matching notebooks once by literal substring', () => {
  const name = "O'Neil";
  json('person', 'add', name);
  json('person', 'add', 'Bea');
  json('like', 'add', name, '70% cocoa');
  json('like', 'add', name, 'fennel');
  json('dislike', 'add', name, 'fennel');
  json('rule', 'add', name, 'avoid peanuts');
  json('size', 'add', name, 'shoes', 'EU 40');
  json('size', 'add', name, 'shoes', 'EU 41');
  json('gift', 'add', name, 'sweater', '--size', 'XL');
  json('gift', 'add', name, 'sweater');
  json('gift', 'add', name, 'book');
  json('trip', 'add', name, 'Cocoa Beach');
  const person = {
    name, likes: ['70% cocoa'], dislikes: ['fennel'], rules: ['avoid peanuts'],
    sizes: [{ item: 'shoes', size: 'EU 41' }],
    gifts: [{ item: 'book', size: null }, { item: 'sweater', size: 'XL' }],
    trips: ['Cocoa Beach'],
  };
  expect(json('show', name)).toEqual({ person });
  for (const term of ["o'n", '%', 'NEL', 'pea', 'shoe', '41', 'book', 'xl', 'BEACH', 'cocoa']) {
    expect(json('query', term)).toEqual({ people: [person] });
  }
  expect(json('query', '_')).toEqual({ people: [] });
  expect(json('query', 'Be')).toEqual({ people: [{ ...empty, name: 'Bea' }, person] });
  expect(run('show', name).stdout).toContain('sweater (XL)');
});

it.each([
  ['NFC', 'Jos\u00e9', 'Jose\u0301'],
  ['NFD', 'Jose\u0301', 'Jos\u00e9'],
])('matches equivalent Unicode in queries while preserving the stored %s name', (_, name, other) => {
  json('person', 'add', name);
  expect.soft(json('query', other)).toEqual({ people: [{ ...empty, name }] });
  expect.soft(json('query', other, '--fuzzy')).toEqual({
    people: [{ name, field: 'name', value: name, type: 'exact', score: 3 }],
  });
  expect.soft(json('query', 'Jose')).toEqual({ people: [] });
  expect.soft(json('query', 'Jose', '--fuzzy')).toEqual({ people: [] });
  failure(1, 'not_found', 'person', 'update', other, 'Renamed');
  failure(1, 'not_found', 'person', 'delete', other);
  expect(json('show', name)).toEqual({ person: { ...empty, name } });
});

it('opts into whole-word typos and reports the matching entry without the rest of the notebook', () => {
  json('person', 'add', 'Fixture');
  json('like', 'add', 'Fixture', 'medium roast espresso');
  json('dislike', 'add', 'Fixture', 'strong perfume');
  expect(json('query', 'espressso')).toEqual({ people: [] });
  const hit = { name: 'Fixture', field: 'likes', value: 'medium roast espresso', type: 'typo', score: 1 };
  for (const term of ['espressso', 'espreso', 'Expresso', 'roast espressso']) {
    expect(json('query', term, '--fuzzy')).toEqual({ people: [hit] });
  }
  const human = run('query', 'espressso', '--fuzzy').stdout;
  expect(human).toContain('typo');
  expect(human).toContain('likes');
  expect(human).toContain('medium roast espresso');
  expect(human).not.toContain('strong perfume');
});

it('joins complete tokens across spaces and hyphens in either direction', () => {
  json('person', 'add', 'Fixture');
  json('gift', 'add', 'Fixture', 'ceramic coffee mug');
  json('size', 'add', 'Fixture', 'linen-shirts', 'EU 41');
  json('trip', 'add', 'Fixture', 'railway');
  expect(json('query', 'coffeemug')).toEqual({ people: [] });
  for (const [term, field, value] of [
    ['coffeemug', 'gifts.item', 'ceramic coffee mug'],
    ['Coffee-Mug', 'gifts.item', 'ceramic coffee mug'],
    ['linen shirts', 'sizes.item', 'linen-shirts'],
    ['EU41', 'sizes.size', 'EU 41'],
    ['rail way', 'trips', 'railway'],
  ] as const) {
    expect(json('query', term, '--fuzzy')).toEqual({
      people: [{ name: 'Fixture', field, value, type: 'token', score: 2 }],
    });
  }
});

it('ranks each person once by best match, then name, before limiting', () => {
  for (const name of ['Z', 'C', 'B', 'A']) json('person', 'add', name);
  json('like', 'add', 'A', 'peenuts');
  json('rule', 'add', 'B', 'no pea-nuts');
  json('like', 'add', 'C', 'peenuts');
  json('rule', 'add', 'C', 'no peanuts');
  json('trip', 'add', 'C', 'Peanuts Cafe');
  json('dislike', 'add', 'Z', 'peanuts');
  const people = [
    { name: 'C', field: 'rules', value: 'no peanuts', type: 'exact', score: 3 },
    { name: 'Z', field: 'dislikes', value: 'peanuts', type: 'exact', score: 3 },
    { name: 'B', field: 'rules', value: 'no pea-nuts', type: 'token', score: 2 },
    { name: 'A', field: 'likes', value: 'peenuts', type: 'typo', score: 1 },
  ];
  expect(json('query', 'PEANUTS', '--fuzzy')).toEqual({ people });
  expect(json('query', 'PEANUTS', '--limit', '2', '--fuzzy')).toEqual({ people: people.slice(0, 2) });
  expect(json('query', 'PEANUTS', '--limit', '1')).toEqual({ people: [json('show', 'C').person] });
});

it('rejects short or distant typos, partial tokens, cross-entry joins and synonyms', () => {
  json('person', 'add', 'Fixture');
  json('trip', 'add', 'Fixture', 'Oslo by train');
  json('like', 'add', 'Fixture', 'coffee mug');
  json('like', 'add', 'Fixture', 'espresso');
  json('size', 'add', 'Fixture', 'shoes', 'EU 41');
  json('dislike', 'add', 'Fixture', 'strong perfume');
  expect(json('query', 'trayn', '--fuzzy').people[0].type).toBe('typo');
  for (const term of [
    'Osla', 'Osloo', 'tran', 'exprxsso', 'feemug', 'mugespresso', 'coffee/mug', 'EU 42',
    'strung perfuma', 'helicopter', 'fragrance',
  ]) {
    expect(json('query', term, '--fuzzy')).toEqual({ people: [] });
  }
});

it('rejects invalid or duplicate query options', () => {
  for (const args of [
    ['--limit'], ['--limit', '0'], ['--limit', '-1'], ['--limit', '1.5'], ['--limit', '1e2'],
    ['--limit', '9007199254740992'], ['--limit', '1', '--limit', '2'], ['--fuzzy', '--fuzzy'],
  ]) failure(2, 'usage', 'query', 'term', ...args);
});

it('updates and deletes rules, trips and sized gifts only for the selected person', () => {
  for (const name of ['Ada', 'Ben']) {
    json('person', 'add', name);
    json('rule', 'add', name, 'no nuts');
    json('trip', 'add', name, 'Lake');
    json('gift', 'add', name, 'coat', '--size', 'M');
  }
  json('rule', 'update', 'Ada', 'no nuts', 'no peanuts');
  json('trip', 'update', 'Ada', 'Lake', 'Hill');
  json('gift', 'update', 'Ada', 'coat', 'parka');
  expect(json('show', 'Ada').person.gifts).toEqual([{ item: 'parka', size: 'M' }]);
  json('gift', 'update', 'Ada', 'parka', 'parka', '--size', 'S');
  expect(json('show', 'Ada').person).toEqual({
    ...empty, name: 'Ada', rules: ['no peanuts'], trips: ['Hill'], gifts: [{ item: 'parka', size: 'S' }],
  });
  json('rule', 'delete', 'Ada', 'no peanuts');
  json('trip', 'delete', 'Ada', 'Hill');
  json('gift', 'delete', 'Ada', 'parka');
  expect(json('show', 'Ada').person).toEqual({ ...empty, name: 'Ada' });
  expect(json('show', 'Ben').person).toEqual({
    ...empty, name: 'Ben', rules: ['no nuts'], trips: ['Lake'], gifts: [{ item: 'coat', size: 'M' }],
  });
});

it('rejects invalid syntax, missing records and conflicting edits without losing data', () => {
  for (const args of [
    [], ['bad'], ['person', 'list', 'extra'], ['person', 'add', '  '], ['query', ''],
    ['show', 'Ada', '--bad'], ['gift', 'add', 'Ada', 'coat', '--size'],
    ['trip', 'add', 'Ada', 'Lake', '--size', 'M'], ['rule', 'update', 'Ada', 'x'],
  ]) failure(2, 'usage', ...args);
  failure(1, 'not_found', 'rule', 'add', 'Ada', 'one');
  json('person', 'add', 'Ada');
  failure(1, 'not_found', 'gift', 'delete', 'Ada', 'coat');
  failure(1, 'not_found', 'trip', 'update', 'Ada', 'absent', 'new');
  json('rule', 'add', 'Ada', 'one');
  json('rule', 'add', 'Ada', 'two');
  failure(1, 'conflict', 'rule', 'update', 'Ada', 'one', 'two');
  expect(json('show', 'Ada').person.rules).toEqual(['one', 'two']);
});

it('shares a WAL notebook across simultaneous writers without duplicating entries', async () => {
  const add = (...args: string[]) => promisify(execFile)(process.execPath, [cli, 'rolodex', ...args], {
    env: { ...process.env, CLANKUTILS_HOME: home },
  });
  await Promise.all(['Ada', 'Ben', 'Ada', 'Cy'].map((name) => add('person', 'add', name)));
  expect(json('person', 'list').people).toEqual([{ name: 'Ada' }, { name: 'Ben' }, { name: 'Cy' }]);
  await Promise.all(['red', 'red', 'blue', 'green'].map((value) => add('trip', 'add', 'Ada', value)));
  expect(json('show', 'Ada').person.trips).toEqual(['blue', 'green', 'red']);
  const db = new DatabaseSync(join(home, 'rolodex', 'rolodex.db'), { readOnly: true });
  try {
    expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all();
    expect(tables.map((row) => row.name)).toEqual(['gifts', 'likes', 'people', 'rules', 'sizes', 'trips']);
  } finally {
    db.close();
  }
});
