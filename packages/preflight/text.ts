import { basename } from 'node:path';

const patterns: [string, RegExp, string][] = [
  ['aws-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, 'Possible AWS access key'],
  ['api-key', /\b(?:sk-(?:proj-)?[\w-]{16,}|AIza[\w-]{35})/i, 'Possible API key'],
  ['token', /\b(?:gh[oprsu]_\w{16,}|github_pat_\w{16,}|xox[baprs]-[\w-]{10,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/i, 'Possible token'],
  ['private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/, 'Possible private key'],
  ['email', /\b[\w.%+-]{1,64}@[\w.-]+\.[a-z]{2,}\b/i, 'Possible email address'],
  ['phone', /(?<![\w.])(?:\+\d(?:[ ().-]?\d){9,14}|(?!\d{10}\b)(?:1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4})(?!\w)/, 'Possible phone number'],
];

const credential = /(?:^|[/?&;._\s"'-])(?:token|secret|password|(?:api[_-]?)?key|signature|credential|cookie|auth|sig|session(?:[_-]?id)?)["']?\s*[=:/]/i;
const assignment = /\b(?:([\w-]{0,64}(?:api[_-]?key|token|secret|password)|aws_secret_access_key)["']?\s*[:=]\s*|(?:authorization\s*:\s*)?bearer\s+)(["']?)([\w+/-]+)/gi;

// Shannon entropy in bits per character. Repeated padding alone is weak evidence.
function entropy(value: string): number {
  const counts = new Map<string, number>();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let bits = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

// Match complete base64 digests before a slash can split one into token candidates.
const integrityDigest = /(?<![\w+-])(?:sha256-[a-z0-9+/]{43}=?|sha384-[a-z0-9+/]{64}|sha512-[a-z0-9+/]{86}(?:==)?)(?![\w+/=-])/gi;
const identifierPart = /^(?:[A-Z]?[a-z]+|[A-Z]+)\d{0,4}$|^\d{1,4}$/;

function hasOpaqueValue(text: string): boolean {
  for (const [value] of text.replace(integrityDigest, ' ').matchAll(/[\w+-]{24,}/g)) {
    // Avoid treating ordinary URL slugs and snake_case names as opaque values.
    if (/[-_]/.test(value) && !(/[a-z]/.test(value) && /[A-Z]/.test(value))) continue;
    if (value.includes('-') && value.split('-').every(part => identifierPart.test(part))) continue;
    if (entropy(value) >= (/\d.*\d/.test(value) ? 3.8 : 4.3)) return true;
  }
  return false;
}

function plausibleValue(match: RegExpExecArray): boolean {
  const [raw, , quote, value] = match;
  if (!value || value.length < 8 || !/[a-z]/i.test(value)) return false;
  const literal = quote || /^authorization\s*:/i.test(raw);
  if (!literal && (/^[A-Z_]+_\d*$/.test(value) || /^[.(]/.test(match.input.slice(match.index + raw.length)))) return false;
  return /\d/.test(value) || (!!literal && /[+/_-]/.test(value)) || (value.length >= 16 && entropy(value) >= 4);
}

export function sensitive(text: string): boolean {
  // Redact even short assigned values and unformatted phone numbers.
  return credential.test(text) || text.search(assignment) !== -1 || /\b\d{10}\b/.test(text) ||
    patterns.some(([, pattern]) => pattern.test(text)) || hasOpaqueValue(text);
}

export type Finding = {
  check: 'scan' | 'lint' | 'images' | 'links';
  file: string;
  line?: number;
  rule: string;
  message: string;
};

export function scan(file: string, lines: string[]): Finding[] {
  const findings: Finding[] = [];
  lines.forEach((text, index) => {
    const rules = new Set<string>();
    for (const [rule, pattern] of patterns) {
      if (pattern.test(text)) rules.add(rule);
    }
    for (const match of text.matchAll(assignment)) {
      if (!plausibleValue(match)) continue;
      const name = match[1];
      rules.add(name && /(?:api[_-]?key|aws_secret_access_key)$/i.test(name) ? 'api-key' : 'token');
    }
    if (!rules.has('api-key') && hasOpaqueValue(text)) rules.add('token');
    for (const [rule, , message] of patterns) {
      if (rules.has(rule)) findings.push({ check: 'scan', file, line: index + 1, rule, message });
    }
  });
  return findings;
}

export function* httpUrls(text: string) {
  for (const match of text.matchAll(/\bhttps?:\/\/(?:[^\s<>"'\x60()]|\([^\s()]*\))+/gi)) {
    yield { index: match.index, url: match[0].replace(/[.,;:!?\]}\u3001\u3002\uff01\uff0c\uff1f]+$/, '') };
  }
}

// twitter-text v3 single-weight ranges. Match whole emoji sequences before code points.
function textWeight(text: string): number {
  let weight = 0;
  for (const [unit] of text.matchAll(/\p{RGI_Emoji}|./gsv)) {
    weight += /^[\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]$/.test(unit) ? 1 : 2;
  }
  return weight;
}

function draftWeight(text: string): number {
  let weight = 0;
  let start = 0;
  for (const { index, url } of httpUrls(text)) {
    if (!URL.canParse(url)) continue;
    weight += textWeight(text.slice(start, index)) + 23;
    start = index + url.length;
  }
  return weight + textWeight(text.slice(start));
}

export function lint(file: string, lines: string[]): Finding[] {
  const findings: Finding[] = [];
  lines.forEach((text, index) => {
    const location = { file, line: index + 1 };
    if (text.includes('\u2014')) {
      findings.push({ check: 'lint', ...location, rule: 'em-dash', message: 'Replace U+2014' });
    }
    if (/[ \t]$/.test(text)) {
      findings.push({ check: 'lint', ...location, rule: 'trailing-space', message: 'Remove trailing whitespace' });
    }
  });
  if (/(?:^|[._-])(?:x|draft|post|tweet)(?:[._-]|$)/i.test(basename(file))) {
    const count = draftWeight(lines.join('\n').replace(/\n$/, '').normalize('NFC'));
    if (count > 280) {
      findings.push({ check: 'lint', file, rule: 'x-length', message: 'Weighted length ' + count + ' exceeds 280' });
    }
  }
  return findings;
}
