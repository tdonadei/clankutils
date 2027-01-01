import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { apps, checked, core, kit, kitRef, repo, tools } from '../src/catalog.mjs'

const read = name => readFileSync('dist/' + name, 'utf8')
const files = readdirSync('dist', {recursive:true})
const pages = files.filter(path => path.endsWith('.html'))
assert.equal(pages.length,18)
assert.deepEqual(tools.map(t=>t.slug), 'preflight watch index rolodex board media books sessions eval meter'.split(' '))
assert.deepEqual(apps.map(a=>[a.name,a.visibility,a.license]), [
  ['Switchboard','Public','AGPL-3.0-only'], ['Ticker','Private','MIT'],
])
assert.match(kitRef,/^[a-f\d]{40}$/)
assert.ok(read('roadmap/index.html').includes(checked))
assert.match(read('install/index.html'),/git clone https:\/\/github.com\/clankutils\/clankutils\.git/)
assert.match(read('core/index.html'),/@clankutils\/core npm package is planned/)
assert.match(read('ticker/index.html'),/Your vitals on the wire\./)
const stamp = /\d+\s*\/\s*\d+|\bavailable\b/i
const cards = read('index.html').match(/<a class="plate"[^>]*>.*?<\/a>/gs)
assert.equal(cards.length,tools.length)
for (const card of cards) assert.doesNotMatch(card,stamp)
for (const item of [core,...tools,...apps]) {
  const index = tools.indexOf(item)
  const url = (index >= 0 ? 'tools/' : '') + item.slug + '/'
  assert.match(item.ref,/^[a-f\d]{7,40}$/)
  const detail = read(url+'index.html')
  assert.ok(detail.includes(repo(item.slug)))
  assert.ok(read('index.html').includes('href="/'+url+'"'))
  assert.ok(detail.includes(item.example.replaceAll('&','&amp;')))
  if (index >= 0) {
    assert.ok(detail.includes(kit+'/blob/main/docs/tools/'+item.slug+'.md'))
  }
  if (index >= 0 || item === core) {
    const heading = detail.match(/<div class="product-inner">.*?<\/h1>/s)[0]
    assert.doesNotMatch(heading,stamp)
    const next = tools[(index+1) % tools.length]
    assert.ok(detail.includes('href="/tools/'+next.slug+'/">Next · '+next.name))
  }
}

const references = new Set()
for (const file of pages) {
  const html = read(file)
  assert.equal(html.match(/<h1>/g)?.length, 1, file)
  assert.doesNotMatch(html, /\u2014|tdonadei\/|npm (i|install) @clankutils|npm run deploy/)
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [,attr,ref] of html.matchAll(/ (href|src)="([^"]+)"/g)) {
    const url = new URL(ref,'https://local.test/'+file)
    if (url.origin !== 'https://local.test') {
      assert.equal(attr,'href')
      assert.match(ref, /^https:\/\/github.com\/clankutils\//)
      references.add(ref)
      continue
    }
    const target = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '')
    assert.ok(existsSync('dist/'+target), file+' -> '+target)
    if (url.hash) assert.ok(read(target).includes('id="'+url.hash.slice(1)+'"'), file+' -> '+ref)
  }
}
for (const asset of files.filter(path=>path.endsWith('.svg'))) {
  assert.doesNotMatch(read(asset),/<script|<image|<foreignObject|href="(?!#)/i)
}
assert.equal(new Set([...references].map(url=>url.split('/')[4])).size,14)
console.log(`${pages.length} pages, ${references.size} GitHub links across 14 repositories. Internal paths, fragments, source labels and command blocks passed.`)
