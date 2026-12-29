import { sensitive } from './text';
import type { Finding } from './text';

type Location = { file: string; line: number };
type Target = Location & { url: string | null };
type Result = Location & { url: string; status: number | null };

export function extractLinks(file: string, lines: string[]): Target[] {
  const targets: Target[] = [];
  lines.forEach((text, index) => {
    const cookieHeader = /\bcookie\s*:/i.test(text);
    for (const match of text.matchAll(/\bhttps?:\/\/(?:[^\s<>"'\x60()]|\([^\s()]*\))+/gi)) {
      const prefix = text.slice(Math.max(0, match.index - 128), match.index);
      const blocked = cookieHeader || (/[:=]\s*["']?$/.test(prefix) && sensitive(prefix));
      const url = blocked ? null : match[0].replace(/[.,;:!?\]}]+$/, '');
      targets.push({ file, line: index + 1, url });
    }
  });
  return targets;
}

async function probe({ file, line, url }: Target): Promise<Result> {
  const result: Result = { file, line, url: '[redacted]', status: null };
  if (!url) return result;
  try {
    const target = new URL(url);
    target.hash = '';
    // Never send userinfo, recognized secrets or signed query parameters.
    if (target.username || target.password || sensitive(decodeURIComponent(target.href))) return result;

    result.url = target.origin + target.pathname;
    const response = await fetch(target, {
      credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(5000),
    });
    result.status = response.status;
    await response.body?.cancel();
  } catch {
    // Keep request errors out of reports. They can contain the original URL.
  }
  return result;
}

export async function checkLinks(targets: Target[]) {
  const links: Result[] = [];
  const findings: Finding[] = [];
  for (let i = 0; i < targets.length; i += 8) {
    links.push(...await Promise.all(targets.slice(i, i + 8).map(probe)));
  }
  for (const { file, line, status } of links) {
    if (status === 404) {
      findings.push({ check: 'links', file, line, rule: 'http-404', message: 'Link returned HTTP 404' });
    } else if (status === null) {
      findings.push({ check: 'links', file, line, rule: 'unchecked', message: 'Could not safely check link' });
    }
  }
  return { links, findings };
}
