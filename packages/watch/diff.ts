function excerpt(bytes: Buffer, first: number, edit: number, mark: string, lines: string[]) {
  const newline = bytes.indexOf('\n', first);
  const last = newline < 0 ? bytes.length : newline;
  // Leave room for the sign and both ellipses in 160 bytes. Cut only between UTF-8 characters.
  let left = last - first <= 152 ? first : Math.max(first, edit - 48);
  while (left < last && (bytes[left]! & 0xc0) === 0x80) left++;
  let right = Math.min(left + 152, last);
  while (right < last && (bytes[right]! & 0xc0) === 0x80) right--;
  const text = bytes.toString('utf8', left, right).replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, ' ');
  lines.push(mark + (left > first ? '...' : '') + text + (right < last ? '...' : ''));
  return last + 1;
}

function changedLines(a: Buffer, b: Buffer, first: number, tail: number) {
  const removed: string[] = [];
  const added: string[] = [];
  const aEnd = a.length - tail;
  const bEnd = b.length - tail;
  let i = first;
  let j = first;
  while ((i < aEnd || j < bEnd) && removed.length < 3 && added.length < 3) {
    // Skip matching lines in place, keeping the byte offset of the next edit.
    let common = 0;
    while (i + common < aEnd && j + common < bEnd && a[i + common] === b[j + common]) {
      common++;
      if (a[i + common - 1] === 10) {
        i += common;
        j += common;
        common = 0;
      }
    }
    if (i < aEnd) i = excerpt(a, i, i + common, '- ', removed);
    if (j < bEnd) j = excerpt(b, j, j + common, '+ ', added);
  }
  return [...removed, ...added];
}

export function diffRange(before: string, after: string) {
  const a = Buffer.from(before);
  const b = Buffer.from(after);
  const limit = Math.min(a.length, b.length);
  let start = 0;
  while (start < limit && a[start] === b[start]) start++;
  // A whole inserted line can share a prefix with the unchanged line that follows it.
  const first = start ? a.lastIndexOf('\n', start - 1) + 1 : 0;
  let tail = 0;
  while (tail < limit - first && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const end = Math.min(tail, limit - start);
  const atLineStart = (bytes: Buffer) => bytes.length === tail || bytes[bytes.length - tail - 1] === 10;
  while (tail && !(atLineStart(a) && atLineStart(b))) tail--;
  const preview = changedLines(a, b, first, tail);
  return { offset_bytes: start, removed_bytes: a.length - start - end, added_bytes: b.length - start - end, preview };
}
