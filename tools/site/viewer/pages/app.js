import { allErrors, feedback, onRead, refresh } from './data.js'
import { openErrors } from './errors.js'
import { openFeedback } from './feedback.js'
import { openOverview } from './overview.js'
import { $, ago, button, el, fill, icon } from './parts.js'
import { openUsage } from './usage.js'

const PAGES = [
  { path: '/', name: 'Overview', icon: 'overview', open: openOverview },
  { path: '/feedback', name: 'Feedback', icon: 'feedback', open: openFeedback },
  { path: '/errors', name: 'Errors', icon: 'errors', open: openErrors },
  { path: '/usage', name: 'Usage', icon: 'usage', open: openUsage },
]

/** How many nobody looked at yet, by page */
const news = { '/feedback': 0, '/errors': 0 }
const pageHere = () => PAGES.find(({ path }) => path === location.pathname)

function drawNav() {
  const here = pageHere()
  fill(
    $('nav'),
    PAGES.map((page) =>
      el(
        'a',
        { href: page.path, 'aria-current': page === here && 'page' },
        icon(page.icon),
        el('span', {}, page.name),
        news[page.path] > 0 &&
          el('b.count', { title: `${news[page.path]} new` }, news[page.path])
      )
    )
  )
  const count = news[here.path] ?? news['/feedback'] + news['/errors']
  document.title = `${count ? `(${count}) ` : ''}${here.name} · Stellar Optimizer`
}

let close
function show() {
  close?.()
  scrollTo(0, 0)
  drawNav()
  const root = el('div.page')
  fill($('page'), root)
  close = pageHere().open(root)
}
function goTo(address) {
  history.pushState(null, '', address)
  show()
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="/"]')
  if (!link || link.target || e.metaKey || e.ctrlKey || e.defaultPrevented)
    return
  e.preventDefault()
  goTo(link.getAttribute('href'))
})
addEventListener('popstate', show)

let state = {}
function drawRead() {
  const { readAt, isReading, isLocal, error } = state
  document.body.classList.toggle('failed', !!error)
  fill(
    $('read'),
    el(
      'span',
      { title: isLocal ? 'The local test store' : 'From Cloudflare' },
      isReading ? 'Reading…' : Number.isFinite(readAt) && `Read ${ago(readAt)}`
    ),
    button(
      {
        ...{ icon: 'refresh', text: 'Refresh', look: isReading && 'busy' },
        title: 'Read Cloudflare again',
      },
      refresh
    )
  )
  fill(
    $('alert'),
    error &&
      el(
        'div.alert',
        {},
        icon('errors'),
        el('span', {}, error),
        button({ text: 'Try again', look: 'quiet' }, refresh)
      )
  )
}
onRead((next) => {
  state = next
  drawRead()
})
setInterval(() => {
  drawRead()
  for (const time of document.querySelectorAll('time[datetime]'))
    time.textContent = ago(time.dateTime)
}, 30_000)

const counted = (path, count) => {
  if (news[path] === count) return
  news[path] = count
  drawNav()
}
drawRead()
show()
feedback.follow(({ items }) =>
  counted('/feedback', items.filter((x) => x.status === 'new').length)
)
// (only watched: the errors are in the database, which the Feedback page does without)
allErrors.watch(({ errors }) =>
  counted(
    '/errors',
    errors.filter((x) => ['new', 'back'].includes(x.status)).length
  )
)
