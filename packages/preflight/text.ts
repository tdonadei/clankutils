import { basename } from 'node:path';

const patterns: [string, RegExp, string][] = [
  ['aws-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/, 'Possible AWS access key'],
  ['api-key', /\b(?:sk-(?:proj-)?[\w-]{16,}|AIza[\w-]{35}|(?:[\w-]{0,64}api[_-]?key|aws_secret_access_key)["']?\s*[:=]\s*["']?[\w-]+)/i, 'Possible API key'],
  ['token', /\b(?:gh[oprsu]_\w{16,}|github_pat_\w{16,}|xox[baprs]-[\w-]{10,}|eyJ[\w-]+\.[\w-]+\.[\w-]+|bearer\s+[\w.-]+|[\w-]{0,64}token["']?\s*[:=]\s*["']?[\w-]+)/i, 'Possible token'],
  ['private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/, 'Possible private key'],
  ['email', /\b[\w.%+-]{1,64}@[\w.-]+\.[a-z]{2,}\b/i, 'Possible email address'],
  ['phone', /(?<![\w.])(?:\+\d(?:[ ().-]?\d){9,14}|(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4})(?!\w)/, 'Possible phone number'],
];

const credential = /(?:^|[/?&;._\s"'-])(?:token|secret|password|(?:api[_-]?)?key|signature|credential|cookie|auth|sig|session(?:[_-]?id)?)["']?\s*[=:/]/i;

export function sensitive(text: string): boolean {
  return credential.test(text) || patterns.some(([, pattern]) => pattern.test(text));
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
    for (const [rule, pattern, message] of patterns) {
      if (pattern.test(text)) findings.push({ check: 'scan', file, line: index + 1, rule, message });
    }
  });
  return findings;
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
    const count = Array.from(lines.join('\n').replace(/\n$/, '')).length;
    if (count > 280) {
      findings.push({ check: 'lint', file, rule: 'x-length', message: count + ' characters exceeds 280' });
    }
  }
  return findings;
}
