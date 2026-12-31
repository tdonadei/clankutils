import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { mkdir, readdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import axe from 'axe-core'
import { preview } from '../src/preview.mjs'

const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
const server = preview()
await once(server, 'listening')
const baseURL = `http://127.0.0.1:${server.address().port}`
const pages = (await readdir('dist',{recursive:true})).filter(p=>p.endsWith('.html'))
const routes = pages.map(p=>'/'+p.replace(/index\.html$/,''))
const errors = []
let scans = 0

async function checkPage(page, path, audit) {
  const response = await page.goto(path)
  assert.equal(response.status(), path === '/missing/' ? 404 : 200)
  const issues = await page.evaluate(async () => {
    await document.fonts.ready
    const problems = []
    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > width) problems.push('horizontal scroll')
    for (const img of document.images) {
      if (!img.complete || !img.naturalWidth || !img.hasAttribute('alt')) problems.push(img.src)
    }
    for (const [selector, min] of [['.cover.switchboard :is(h1,h3) img',180],['.cover.ticker :is(h1,h3) img',120],['.ticker .cover-art img',150]]) {
      const image = document.querySelector(selector)
      if (image && image.width < min) problems.push(selector+' below '+min)
    }
    for (const el of document.querySelectorAll('a,h1,h2,h3,p,pre,button,img')) {
      if (el.matches(".sr,.skip:not(:focus)")) continue
      const rect = el.getBoundingClientRect()
      if (rect.right > width+1 || rect.left < -1 || el.scrollWidth > el.clientWidth+2 && el.clientWidth) {
        problems.push(el.outerHTML.slice(0,90))
      }
    }
    return problems
  })
  const key = `${path} at ${page.viewportSize().width}px`
  if (issues.length) errors.push([key,...issues])
  if (audit) {
    await page.evaluate(axe.source)
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run({ runOnly: {
        type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'],
      } })
      return result.violations.map(v=>[v.id, v.nodes.map(n=>n.target)])
    })
    if (violations.length) errors.push([key,...violations])
    scans++
  }
}

try {
  const page = await browser.newPage({baseURL, reducedMotion:'reduce', permissions:['clipboard-read','clipboard-write']})
  page.setDefaultTimeout(6000)
  page.on('console', msg=>{ if(msg.type()==='error' && !msg.text().includes('404')) errors.push(msg.text()) })
  page.on('request',req=>{ if (!req.url().startsWith(baseURL+'/')) errors.push(req.url()) })
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',r=>{ if(r.status()>=400 && !r.url().endsWith('/missing/')) errors.push(r.url()) })
  for (const width of [1440, 961, 768, 561, 390, 320]) {
    await page.setViewportSize({width,height:900})
    for (const path of routes) await checkPage(page,path,width===1440 || width===390)
    console.log(`${width}px · ${routes.length} pages`)
  }
  await checkPage(page, '/missing/',false)
  await page.goto('/')
  const press = key=>page.keyboard.press(key)
  await press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.className), 'skip')
  assert.ok(await page.locator(".skip").evaluate(el=>el.getBoundingClientRect().width > 80))
  await press('Enter')
  assert.equal(await page.evaluate(()=>document.activeElement.id), 'main')
  const menu = page.getByRole('button',{name:'Menu'})
  await menu.focus()
  await press('Enter')
  await press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Local tools')
  await press('Escape')
  assert.equal(await menu.getAttribute('aria-expanded'),'false')
  assert.equal(await menu.evaluate(el=>el === document.activeElement),true)
  await press('Space')
  await press('Tab')
  await press('Enter')
  await page.waitForURL('**/#tools')
  const search = page.getByRole('searchbox')
  await search.fill('no matches here')
  await page.getByRole('button',{name:'Show all tools'}).click()
  assert.equal(await page.locator('.plate:visible').count(),10)
  await search.fill('handOff')
  assert.equal(await page.locator('.plate:visible').count(),1)
  await page.getByRole('button',{name:'List view'}).click()
  assert.equal(await page.locator('.plate:visible').evaluate(el=>getComputedStyle(el).display),'grid')
  assert.equal(await page.locator('.plate:visible').evaluate(el=>getComputedStyle(el).transitionDuration),'0s')
  await press('Tab')
  await press('Enter')
  await page.waitForURL('**/tools/board/')
  await page.getByRole('link',{name:'Try a command'}).click()
  await page.getByRole('button',{name:'Copy'}).click()
  await page.getByText('Copied',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()), await page.locator('pre code').innerText())
  await page.getByRole('link',{name:'Install CLI'}).click()
  await page.locator('summary').click()
  assert.equal(await page.locator('details').evaluate(el=>el.open),true)
  await page.setViewportSize({width:1440,height:900})
  await page.locator('#primary').getByText('Docs').click()
  await page.getByText('Ticker setup').click()
  await page.getByText('Ticker roadmap').click()
  await page.waitForURL('**/roadmap/#ticker')
  await page.getByText('Explore Switchboard').click()
  await page.waitForURL('**/switchboard/')
  const plain = await browser.newPage({baseURL,javaScriptEnabled:false, viewport:{width:320,height:700}})
  await plain.goto('/')
  assert.ok(await plain.locator('#primary').isVisible())
  assert.equal(await plain.locator('.plate:visible').count(),10)
  await plain.locator('.preflight a').click()
  assert.ok(await plain.locator('pre code').isVisible())
  assert.deepEqual(errors,[])
  console.log(`${scans} axe scans passed. Navigation, keyboard, filter, copy, reduced motion, JS-off and 404 checks passed.`)

  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, {recursive:true})
    for (const [device,width,height] of [['desktop',1440,960],['mobile',390,844]]) {
      const shot = await browser.newPage({baseURL,viewport:{width,height},deviceScaleFactor:2,reducedMotion:'reduce'})
      for (const route of ['/','/tools/board/','/switchboard/','/ticker/','/install/','/roadmap/']) {
        await shot.goto(route)
        await shot.evaluate(()=>document.fonts.ready)
        const name = route.split('/').filter(Boolean).pop() || 'catalog'
        await shot.screenshot({path:`${process.env.CAPTURES}/${name}-${device}.png`,fullPage:true})
      }
      await shot.close()
    }
  }
} finally {
  server.close()
  await browser.close()
}
