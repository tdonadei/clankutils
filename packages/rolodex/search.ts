export function lookupText(text: string) {
  // Canonicalize before casing and recompose any marks introduced by uppercasing.
  return text.normalize('NFC').toUpperCase().normalize('NFC');
}

// Keep punctuation as a boundary. Only whitespace and hyphens may disappear.
function tokens(text: string) {
  return text.match(/[\p{L}\p{M}\p{N}]+|[^\s-]/gu) ?? [];
}

function oneEdit(left: string, right: string) {
  if (!/^\p{L}{5,}$/u.test(left) || !/^\p{L}{5,}$/u.test(right)) return false;
  const a = [...left];
  const b = [...right];
  if (Math.abs(a.length - b.length) > 1) return false;

  // At the first difference, skip one letter in the longer word, or both for a substitution.
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const tailA = a.slice(a.length >= b.length ? i + 1 : i);
  const tailB = b.slice(b.length >= a.length ? i + 1 : i);
  return tailA.join('') === tailB.join('');
}

function hasTypo(words: string[], start: number, terms: string[]) {
  if (start + terms.length > words.length) return false;
  let edited = false;
  for (let i = 0; i < terms.length; i++) {
    const word = words[start + i]!;
    const term = terms[i]!;
    if (word === term) continue;
    if (edited || !oneEdit(term, word)) return false;
    edited = true;
  }
  return edited;
}

export function matcher(text: string) {
  const needle = lookupText(text);
  const terms = tokens(needle);
  const joined = terms.join('');
  return (value: string) => {
    const upper = lookupText(value);
    if (upper.includes(needle)) return { type: 'exact', score: 3 };
    const words = tokens(upper);
    let typo = false;
    for (let start = 0; start < words.length; start++) {
      let offset = 0;
      for (let i = start; i < words.length; i++) {
        const word = words[i]!;
        if (!joined.startsWith(word, offset)) break;
        offset += word.length;
        if (offset === joined.length) return { type: 'token', score: 2 };
      }
      typo ||= hasTypo(words, start, terms);
    }
    return typo ? { type: 'typo', score: 1 } : undefined;
  };
}
