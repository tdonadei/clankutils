const menu = document.querySelector('.menu-toggle')
const navigation = document.querySelector('#primary')
function expand(open) {
  menu.setAttribute('aria-expanded', String(open))
}
menu.hidden = false
menu.addEventListener('click', () => expand(menu.getAttribute('aria-expanded') !== 'true'))
navigation.addEventListener('click', () => expand(false))
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    expand(false)
    menu.focus()
  }
})
document.querySelector('.masthead').addEventListener('focusout', event => {
  if (!event.currentTarget.contains(event.relatedTarget)) expand(false)
})

const search = document.querySelector('input[type="search"]')
if (search) {
  document.querySelector('.controls').hidden = false
  const catalog = document.querySelector('#catalog')
  const cards = [...catalog.children]
  const count = document.querySelector('#matches')
  const empty = document.querySelector('#empty')
  const views = document.querySelectorAll('[data-view]')
  function filter() {
    const term = search.value.trim().toLowerCase()
    let total = 0
    for (const item of cards) {
      const text = item.querySelector('h3').textContent + ' ' + item.querySelector('p').textContent
      item.hidden = !(text + ' ' + item.dataset.terms).toLowerCase().includes(term)
      if (!item.hidden) total++
    }
    count.textContent = `${total} matching tool${total === 1 ? '' : 's'}`
    empty.hidden = total > 0
  }
  search.addEventListener('input', filter)
  addEventListener('pageshow', filter)
  empty.querySelector('button').addEventListener('click', () => {
    search.value = ''
    filter()
    search.focus()
  })
  for (const view of views) {
    view.addEventListener('click', () => {
      for (const option of views) option.setAttribute('aria-pressed', String(option === view))
      catalog.classList.toggle('rows', view.dataset.view === 'list')
    })
  }
}

for (const button of document.querySelectorAll('.copy-code')) {
  if (!navigator.clipboard?.writeText) continue
  button.hidden = false
  const label = button.querySelector('span')
  const code = button.closest('.terminal-box').querySelector('code')
  let timer
  button.addEventListener('click', async () => {
    clearTimeout(timer)
    try {
      await navigator.clipboard.writeText(code.textContent)
      label.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      label.textContent = 'Copy manually'
    }
    timer = setTimeout(() => { label.textContent = 'Copy' }, 2400)
  })
}
