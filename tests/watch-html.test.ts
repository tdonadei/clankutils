import { expect, it } from 'vitest';
import { visibleText } from '../packages/watch/html';

it('ignores rotating markup on a blob page but keeps visible IDs and code', () => {
  const blob = (n: number, line = 'build-123') => `<!doctype html>
    <head><meta name="csrf-token" content="sample-${n}"></head>
    <body><!-- request ${n} --><input type="hidden" value="${n}">
      <h1 id="path-${n}">src/<span>app.ts</span></h1>
      <script nonce="sample-${n}">if (a < b) { let str = "<p>${n}</p>"; }</script>
      <pre data-label="a > ${n}">  ${line}\n  return a &lt; b</pre></body>`;
  expect(visibleText(blob(1))).toBe('src/app.ts\n  build-123\n  return a < b');
  expect(visibleText(blob(2))).toBe(visibleText(blob(1)));
  expect(visibleText(blob(3, 'build-124'))).not.toBe(visibleText(blob(1)));
});

it('keeps the status page stable until the displayed status changes', () => {
  const status = (n: number, state = 'Operational') => `
    <STYLE>.component-${n} { color: green }</STYLE>
    <div class="component-${n}">API&nbsp;requests <b>${state}</b></div>
    <SCRIPT type="application/json">{"refresh":${n}}</SCRIPT>
    <p>Last incident: &#65; &#x26; B</p>`;
  expect(visibleText(status(1))).toBe('API requests Operational\nLast incident: A & B');
  expect(visibleText(status(2))).toBe(visibleText(status(1)));
  expect(visibleText(status(3, 'Degraded'))).toContain('API requests Degraded');
});

it('preserves inline text boundaries and decodes entities only in text', () => {
  expect(visibleText('<p>v<span>1.0</span>  &amp;\n 2 < 3<br>&lt;script&gt; &#x1f680;</p>'))
    .toBe('v1.0 & 2 < 3\n<script> 🚀');
});

it('skips hidden subtrees without hiding adjacent text or matching quoted attributes', () => {
  expect(visibleText('<input hidden><div hidden><div>x</div>y</div><p title="a hidden flag">v2</p>'))
    .toBe('v2');
});

it('keeps adjacent text after self-closing elements and unquoted attribute values', () => {
  expect(visibleText('<svg><title /></svg><p>Price 1.0</p>')).toBe('Price 1.0');
  expect(visibleText('<script src="/app.js" /><p>Price 1.1</p>')).toBe('Price 1.1');
  expect(visibleText('<span data-label= hidden>visible</span>')).toBe('visible');
});
