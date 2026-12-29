import { expect, it } from 'vitest';
import { diffRange } from '../packages/watch/diff';

it('keeps byte-level offsets but previews whole UTF-8 lines', () => {
  expect(diffRange('top\ncafé\nend', 'top\ncafè\nend')).toEqual({
    offset_bytes: 8, removed_bytes: 1, added_bytes: 1,
    preview: ['- café', '+ cafè'],
  });
});

it('shows only inserted or deleted lines even when the next line shares a prefix', () => {
  const old = 'one\nnext\nlast';
  const updated = 'one\nnew\nnext\nlast';
  expect(diffRange(old, updated).preview).toEqual(['+ new']);
  expect(diffRange(updated, old).preview).toEqual(['- new']);
});

it('skips unchanged lines between edits before applying the preview limit', () => {
  const { preview } = diffRange('one\ntwo\nthree\nfour\nfive', 'ONE\ntwo\nthree\nfour\nFIVE');
  expect(preview).toEqual(['- one', '- five', '+ ONE', '+ FIVE']);
});

it('neutralizes remote terminal and direction controls', () => {
  const { preview } = diffRange('old', 'a\x1b[2J\r\u009b\u2028\u202eZ');
  expect(preview).toEqual(['- old', '+ a [2J    Z']);
});

it('bounds the excerpt around a late edit without splitting UTF-8', () => {
  const prefix = '界'.repeat(1_700_000);
  const suffix = '🌲'.repeat(100);
  const { preview } = diffRange(prefix + 'old' + suffix, prefix + 'new' + suffix);
  expect(preview).toEqual([expect.stringContaining('old'), expect.stringContaining('new')]);
  for (const line of preview) {
    expect(Buffer.byteLength(line)).toBeLessThanOrEqual(160);
    expect(line).not.toContain('\ufffd');
  }
});

it('limits newline-heavy replacements to three lines per side', () => {
  const lines = '\n'.repeat(5 * 1024 * 1024 - 8);
  expect(diffRange('a\nb\nc\n' + lines + 'd', 'e\nf\ng\n' + lines + 'h').preview)
    .toEqual(['- a', '- b', '- c', '+ e', '+ f', '+ g']);
});
