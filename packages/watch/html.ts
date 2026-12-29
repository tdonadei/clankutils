const blocks = /^(?:address|article|aside|blockquote|br|dd|div|dl|dt|figure|figcaption|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|td|th|tr|ul)$/;
const voidTags = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#(?:x[\da-f]+|\d+));/gi, (match, name: string) => {
    if (!name.startsWith('#')) return entities[name.toLowerCase()]!;
    const code = Number(name.slice(1).replace(/^x/i, '0x'));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : match;
  });
}

// Scan once, skipping quoted attributes (including '>') and raw script/style
// contents. Collapse whitespace across inline tags, preserving code in <pre>.
export function visibleText(html: string): string {
  const tags = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:.-]*|[!?])/gi;
  const attributes = /"[^"]*"|'[^']*'|=\s*[^\s"'<>]+|\shidden(?=[\s=>/])|>/gi;
  const lines: string[] = [];
  let start = 0;
  let text = '';
  let pre = false;
  let hidden = '';
  let depth = 0;

  function flush() {
    const line = pre ? text : text.match(/\S+/g)?.join(' ');
    if (line) lines.push(line);
    text = '';
  }

  for (let tag; (tag = tags.exec(html));) {
    if (!depth) text += decode(html.slice(start, tag.index));
    start = tags.lastIndex;
    const name = tag[2]?.toLowerCase();
    if (!name) continue; // Comment.
    const closing = tag[1] === '/';
    attributes.lastIndex = start;
    let hide = name === 'template';
    for (let attr; (attr = attributes.exec(html)) && attr[0] !== '>';) {
      if (/^\s/.test(attr[0])) hide = true;
    }
    start = tags.lastIndex = attributes.lastIndex || html.length;
    const selfClosing = html[start - 2] === '/';
    if (!closing && !selfClosing && /^(script|style|noscript|title)$/.test(name)) {
      const end = new RegExp('</' + name + '\\s*>', 'gi');
      end.lastIndex = start;
      start = tags.lastIndex = end.test(html) ? end.lastIndex : html.length;
      continue;
    }
    if (depth) {
      if (name === hidden && !selfClosing) depth += closing ? -1 : 1;
      continue;
    }
    if (hide && !closing && !selfClosing && !voidTags.test(name)) {
      hidden = name;
      depth = 1;
      continue;
    }
    if (blocks.test(name)) flush();
    if (name === 'pre') pre = !closing && !selfClosing;
  }
  if (!depth) text += decode(html.slice(start));
  flush();
  return lines.join('\n');
}
