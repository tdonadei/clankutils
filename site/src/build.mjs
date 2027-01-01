import { cpSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { apps, checked, core, doc, install, kit, repo, tools } from './catalog.mjs'

rmSync('dist', { recursive: true, force: true })
cpSync('public', 'dist', { recursive: true })

// Generated from the same fields as the catalog. Keep the CSP free of inline styles.
writeFileSync('dist/fields.css', [...tools, core].map(t =>
  `.${t.slug} { --field: ${t.color} }`
).join('\n'))

const paths = {
  right: 'M4 12h16m-7-7 7 7-7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  up: 'M12 20V4m-7 7 7-7 7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  out: 'M5 19 19 5M6 5h13v13',
  terminal: 'm3 5 7 7-7 7m10-1h8',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5L21 21',
  copy: 'M9 8h11v13H9zM5 16H3V3h11v1',
  menu: 'M2 5h20M2 12h20M2 19h20',
  close: 'm4 4 16 16M4 20 20 4',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
}
function icon(name) {
  return `<svg class="icon ${name}" width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const signature = `<a class="signature" href="/"><img src="/art/signature.svg" width="199" height="46" alt="clankutils home"></a>`
const primary = [
  ['/#tools', 'Local tools'], ['/#cloud', 'Cloud apps'], ['/install/', 'Install'],
  ['/roadmap/', 'Roadmap'], ['/docs/', 'Docs'],
]
const navigation = route => primary.map(([url,label]) =>
  `<a href="${url}"${route === url ? ' aria-current="page"' : ''}>${label}</a>`
).join('')
const link = (url, label) => `<a class="link" href="${url}">${label}${icon(url.startsWith('https:') ? 'out' : 'right')}</a>`
const button = (url,label,symbol='right') => `<a class="button" href="${url}">${label}${icon(symbol)}</a>`
const installLink = `<a class="button outline" href="/install/">${icon('terminal')}Install CLI</a>`
const breadcrumb = (url,label) => `<a class="back mono" href="${url}">${icon('back')}${label}</a>`
const number = n => String(n).padStart(2, '0')
const face = `<img src="/art/clank.svg" alt="${core.alt}" width="525" height="522" fetchpriority="high">`
const star = `<svg aria-hidden="true" viewBox="0 0 40 48"><path fill="currentColor" d="M20 0Q23 22 40 24Q23 27 20 48Q17 27 0 24Q17 22 20 0Z"/></svg>`
const checkedLabel = `<time datetime="${checked}">${new Date(checked).toLocaleDateString('en-US',{dateStyle:'long',timeZone:'UTC'})}</time>`

function page(route, title, description, content) {
  const dest = route === '/404.html' ? 'dist/404.html' : 'dist' + route + 'index.html'
  if (route !== '/404.html') mkdirSync('dist' + route, {recursive:true})
  writeFileSync(dest, `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · clankutils</title>
  <meta name="description" content="${escape(description).replaceAll('"', '&quot;')}">
  <meta name="theme-color" content="#FFFAED">
  <link rel="icon" href="/art/mark.svg" type="image/svg+xml">
  <link rel="license" href="/docs/#credits">
  <link rel="preload" href="/fonts/lilita-one-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/dm-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/fields.css">
  <script defer src="/site.js"></script>
</head>
<body id="top">
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <div class="wrap topbar">
    ${signature}
    <button hidden class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary">Menu ${icon('menu')}${icon('close')}</button>
    <nav id="primary" aria-label="Main">
      ${navigation(route)}
      <a class="github" href="${kit}" aria-label="GitHub, private clankutils repository">${icon('lock')}GitHub ${icon('out')}</a>
    </nav>
  </div>
</header>
<main id="main" tabindex="-1">${content}</main>
<footer>
  <div class="wrap">
    <div class="foot-top">${signature}<nav aria-label="Footer">${navigation(route)}</nav></div>
    <div class="foot-base">
      <a href="/docs/#credits">Artwork &amp; licenses</a>
      <a href="${kit}">${icon('lock')}Private kit on GitHub ${icon('out')}</a>
      <a href="#top">Back to top ${icon('up')}</a>
    </div>
  </div>
</footer>
</body>
</html>\n`)
}

function code(text, label = 'Bash') {
  return `<div class="terminal-box">
    <div class="bar mono"><span>${icon('terminal')}${label}</span>
      <button type="button" hidden class="copy-code" aria-live="polite">${icon('copy')}<span>Copy</span></button>
    </div>
    <pre><code>${escape(text)}</code></pre>
  </div>`
}

function plate(tool) {
  return `<li class="${tool.slug}" data-terms="${escape(tool.description)}">
    <a class="plate" href="/tools/${tool.slug}/">
      <div class="plate-title"><h3>${tool.name}</h3>${icon('out')}</div>
      <img src="/art/${tool.slug}.svg" width="640" height="530" alt="${tool.alt}">
      <p>${tool.title}</p>
      <div class="stamp mono"><span>${tool.number} / ${tools.length}</span><span class="available">Available</span></div>
    </a>
  </li>`
}

function cover(app, detail = false) {
  const tag = detail ? 'h1' : 'h3'
  return `<div class="cover ${app.slug}">
    <div class="cover-text">
      <${tag}><img src="/art/${app.slug}/${app.logo}.svg" alt="${app.name}"></${tag}>
      <p class="tagline">${app.title}</p>
      <p>${app.description}</p>
      ${detail
        ? `<div class="mono">${app.visibility} source · ${app.license}</div>`
        : link('/'+app.slug+'/', 'Explore '+app.name)}
    </div>
    <div class="cover-art"><img src="/art/${app.slug}/${app.art}.svg" alt="${app.alt}"></div>
  </div>`
}

page('/', 'Better tools for autonomous agents', 'Ten local Unix tools, one shared CLI and two self-hosted apps for AI assistants. Explore the toolkit, try a command and check the roadmap.', `
  <section class="hero">
    <div class="wrap hero-inner">
      <div>
        <p class="kicker mono">Tools for autonomous agents</p>
        <h1>Better tools.<br>Better agents.</h1>
        <p class="lead">Give your AI agent a way to remember work across chats, catch mistakes, and talk to other agents.</p>
        <div class="actions">${button('#tools','Explore tools','down')}${installLink}</div>
      </div>
      <div class="mechanic">${face}${star}${star}${star}</div>
    </div>
  </section>
  <section class="wrap section" id="tools" aria-labelledby="tools-title">
    <div class="toolbar">
      <div><h2 id="tools-title">Local tools</h2>
        <p class="intro">Ten Unix tools on your agent’s machine. One <a href="/core/">clank</a> command.</p></div>
      <div class="controls" hidden>
        <label class="search-box">${icon('search')}<input type="search" placeholder="Find a tool" aria-label="Find a local tool" autocomplete="off" aria-controls="catalog"></label>
        <div class="switch" role="group" aria-label="Catalog view">
          <button type="button" data-view="grid" aria-label="Grid view" aria-pressed="true">${icon('grid')}</button>
          <button type="button" data-view="list" aria-label="List view" aria-pressed="false">${icon('list')}</button>
        </div>
      </div>
    </div>
    <p class="sr" role="status" id="matches"></p>
    <ul id="catalog" class="catalog">${tools.map(plate).join('')}</ul>
    <div id="empty" hidden><p>No local tools match that search.</p><button type="button" class="button">Show all tools</button></div>
    <div class="handoff">
      <div><div class="mono">The shared core</div>
        <h2>Pick up where you left off.</h2>
        <p>A new chat starts halfway through planning a trip. Your agent checks the last note on the board and gets straight to finding a room.</p>
        ${link('/core/', 'Meet the CLI')}
      </div>
      <div class="sample">
        <p><b>$</b> clank board digest latest</p>
        <p>Train booked. Find a hotel.</p>
      </div>
    </div>
  </section>
  <section id="cloud" class="wrap section" aria-labelledby="cloud-title">
    <h2 id="cloud-title">Cloud apps</h2>
    <p class="intro">Two apps you host separately on Cloudflare Workers.</p>
    <div class="covers">${apps.map(app => cover(app)).join('')}</div>
  </section>
  <aside class="endcap"><div class="wrap">
    <h2>What’s next?</h2>${button('/roadmap/','See the roadmap')}
  </div></aside>`)

for (const tool of [...tools,core]) {
  const isCore = tool === core
  const next = tools[Number(tool.number) % tools.length || 0]
  page(isCore ? '/core/' : `/tools/${tool.slug}/`, isCore ? 'Shared core and CLI' : tool.name, tool.description, `
    <div class="product ${tool.slug}">
      <div class="wrap">
        ${breadcrumb('/#tools','Local tools')}
        <div class="product-inner">
          <div>
            <div class="mono">${isCore ? 'Shared core' : `Tool ${tool.number} / ${tools.length}`} · Available in the private kit</div>
            <h1>${tool.name}</h1>
            <p class="tagline">${tool.title}</p>
            <p>${tool.description}</p>
            <div class="actions">${button('#usage','Try a command','down')}${installLink}</div>
          </div>
          ${isCore ? face : `<img src="/art/${tool.slug}.svg" width="640" height="530" alt="${tool.alt}">`}
        </div>
      </div>
    </div>
    <div class="wrap columns section" id="usage">
      <section>
        <h2>${tool.action}</h2>
        <p>After <a href="/install/">installing the CLI</a>, run this in the kit checkout on your agent’s Linux machine.${isCore ? '' : ' Use a <a href="/install/#sample">fresh data directory</a> for examples.'}</p>
        ${code(tool.example)}
        <p>${tool.result}</p>
        <p>${tool.tip}</p>
      </section>
      <aside class="references">
        <h2>Field notes</h2>
        <p>${isCore ? 'The kit includes the CLI today. The separate @clankutils/core npm package is planned.' : `Use <code>clank ${tool.slug} --help</code> for options. The full install also adds <code>clank-${tool.slug}</code>.`}</p>
        <p>Kit license · MIT<br>Source links require GitHub access.</p>
        ${link(tool.guide,isCore?'CLI conventions':'Full tool guide')}
        ${link(repo(tool.slug),'Private '+tool.slug+' source')}
        ${link('/roadmap/#local','Local roadmap')}
      </aside>
    </div>
    <div class="wrap next">${breadcrumb('/#tools','All tools')}${link('/tools/'+next.slug+'/','Next · '+next.name)}</div>`)
}

for (const app of apps) {
  page('/'+app.slug+'/', app.name, app.description, `
    <div class="wrap standalone ${app.slug}">
      ${breadcrumb('/#cloud','Cloud apps')}
      ${cover(app, true)}
      <div class="columns section">
        <section>
          <h2>Prepare a local build</h2>
          <p>${app.setup}</p>${code(app.example)}
          <p>The local build stops before deployment. ${app.visibility === 'Private' ? 'The repository and guides require GitHub access.' : ''}</p>
          ${link(app.docs + app.guide, 'Cloudflare setup guide')}
        </section>
        <aside class="references">
          <h2>How it works</h2><p>${app.use}</p><p>${app.note}</p>
          ${link(app.docs + app.more,app.link)}
          ${link(app.source, app.visibility+' repository')}
          ${link('/roadmap/#'+app.slug,app.name+' roadmap')}
        </aside>
      </div>
    </div>`)
}
function heading(kicker,title,description) {
  return `<div class="page-heading"><div class="wrap">
    <p class="kicker mono">${kicker}</p><h1>${title}</h1><p>${description}</p>
  </div></div>`
}

page('/install/','Install the CLI','Set up clankutils in your AI agent’s Linux environment and check the ten local tools.', `
  ${heading('Local setup','Install the CLI','Run these commands on your agent’s Linux machine. You’ll need access to the private clankutils repository, Git, Bash, npm and Node.js 24 or newer.')}
  <div class="wrap section columns">
    <div class="steps">
      <section><h2>Install the whole kit</h2>
        <p>Check <code>node -v</code> first. Start in a writable directory with GitHub access already set up. The installer creates links in <code>~/.local/bin</code> and replaces existing files or links with the same names.</p>
        ${code(install)}
        <p>Keep the checkout in place and add <code>~/.local/bin</code> to your PATH for future shells. Both <code>clank</code> and <code>clankutils</code> point to this build.</p>
        <details><summary>Only need one tool link?</summary>
          <p>In a fresh checkout, replace the installer line with <code>./scripts/install.sh --only board &amp;&amp;</code> to add just the two CLI aliases and <code>clank-board</code>. The CLI still bundles all ten tools.</p>
        </details>
      </section>
      <section><h2>Check the results</h2>
        <p>The doctor report should pass its required checks. Look in <code>data.binaries</code> for optional helpers, then confirm that the list shows all ten tools as available.</p>
        <p>Install Poppler for PDF tools, FFmpeg for image and video tasks, WeasyPrint with <code>--allowed-protocols</code> and Poppler for HTML rendering, or Python 3 for RSS. Rerun <code>clank doctor --json</code> after changes.</p>
      </section>
      <section id="sample"><h2>Try a clean handoff</h2>
        <p>Open another shell in the checkout with <code>clank</code> on your PATH. Set a temporary home for this shell to try examples without mixing sample records with existing work.</p>
        ${code('demo=$(mktemp -d) && export CLANKUTILS_HOME="$demo" &&\n' + tools.find(t => t.slug === 'board').example)}
        <p>Check for “Train booked. Find a hotel.” Keep this shell open for more examples, then close it to return to your usual settings.</p>
        ${link('/#tools','Browse all examples')}
      </section>
    </div>
    <aside class="references"><h2>Where data lives</h2>
      <p>The default is <code>~/.local/share/clankutils</code>. Notes, files and SQLite databases last as long as that storage does.</p>
      <p>Set <code>CLANKUTILS_HOME</code> to choose another directory. Agents using the same home can share everything there.</p>
      ${link('/core/', 'Shared core')}
      ${link(doc('conventions'), 'Private CLI guide')}
      <h2>Cloud apps</h2><p>Set these up separately from the local kit.</p>
      ${apps.map(app => link('/'+app.slug+'/',app.name+' setup')).join('')}
    </aside>
  </div>`)

const milestones = [
  {
    slug:'local', name:'Local tools &amp; core', visibility:'Private',
    now:'All ten commands work through the shared CLI. Each tool and the core also have separate private source repositories.',
    next:'Package the shared core as @clankutils/core on npm. For now, install from the private kit checkout.',
    stage:'Planned', path:'/install/', label:'Install the kit', reference:doc('roadmap'),
  },
  ...apps.map(a => ({...a, path:'/'+a.slug+'/', label:'Explore '+a.name, reference:a.docs+a.roadmap})),
]
page('/roadmap/', 'Roadmap', 'Check source availability, current features and proposed changes across clankutils.', `
  ${heading('Checked '+checkedLabel, 'Roadmap', 'What’s in the code today and what’s on the drawing board. Hosts decide when to update their own apps.')}
  <div class="wrap milestones">
    ${milestones.map((m,i)=>`<section class="milestone ${m.slug}" id="${m.slug}">
      <div><span class="mono">${number(i+1)} / ${m.visibility} source</span>
        <h2>${m.name}</h2>${link(m.path,m.label)}
      </div>
      <div><h3 class="mono">In the source</h3><p>${m.now}</p>
        ${link(m.reference,m.visibility+' roadmap notes')}
      </div>
      <div><h3 class="mono">${m.stage}</h3><p>${m.next}</p></div>
    </section>`).join('')}
  </div>`)

page('/docs/', 'Docs', 'A field guide to CLI usage, setup, source access, and artwork licenses.', `
  ${heading('Reference','Docs','Start with a command or jump straight to a setup guide. Private GitHub links require access to that repository.')}
  <div class="wrap columns section">
    <section><h2>Command reference</h2>
      <ul class="directory">${[core,...tools].map(t=>`<li class="${t.slug}">
        <a href="${t===core ? '/core/' : '/tools/'+t.slug+'/'}"><b>${t.name}</b><span>${t.title}</span>${icon('right')}</a>
      </li>`).join('')}</ul>
    </section>
    <aside class="references"><h2>Get started</h2>
      ${link('/install/','Install the CLI')}
      ${link('/install/#sample','Try a handoff')}
      ${link('/roadmap/','Roadmap')}
      <h2>Cloud apps</h2>
      ${apps.map(a=>link('/'+a.slug+'/',a.name+' setup')).join('')}
      <h2>Private kit docs</h2>
      ${link(doc('conventions'),'CLI conventions')}
      ${link(doc('benchmarks'),'Offline benchmarks')}
    </aside>
  </div>
  <section class="wrap credits section" id="credits">
    <h2>Artwork &amp; licenses</h2>
    <p>The kit and its illustrations use the <a href="/art/LICENSE.txt">MIT license</a>. The
    <a href="${apps[0].source}/tree/${apps[0].ref}/src/signal">Switchboard originals</a>
    retain their <a href="/art/switchboard/LICENSE.txt">AGPL-3.0-only license</a>.
    Ticker’s Case Notes artwork retains its <a href="/art/ticker/LICENSE.txt">MIT license</a>.</p>
    <p>Local typefaces and SIL Open Font License notices for
    ${['Lilita One','DM Sans','DM Mono','Zilla Slab'].map(name=>`<a href="/fonts/licenses/${name.toLowerCase().replace(' ','-')}.txt">${name}</a>`).join(', ')}.</p>
  </section>`)

page('/404.html', 'Page missing', 'Find the clankutils catalog.', `
  ${heading('Error 404','Page missing','This address has no entry in the catalog.')}
  <div class="wrap section">${button('/','Back to clankutils','back')}</div>`)
