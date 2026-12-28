import { errorText, inFile } from './errorText.js'
import {
  $,
  ago,
  choicesFrom,
  dayName,
  el,
  keepChoices,
  number,
  read,
  regionName,
  SITES,
  select,
  toast,
} from './parts.js'

/** How bad each kind is for the player */
const LEVELS = {
  ...{ crash: 'high', died: 'high', start: 'high', storage: 'high' },
  ...{ load: 'middle', error: 'middle', rejection: 'middle' },
  ...{ logged: 'low', warned: 'low' },
}
const STATUSES = {
  back: 'Came back',
  new: 'New',
  seen: 'Seen',
  done: 'Fixed',
  ignored: 'Ignored',
}
const isOpen = (x) => !['done', 'ignored'].includes(x.status)
const DEFAULTS = {
  ...{ days: '30', sort: 'visits', status: 'open' },
  ...{ kind: 'all', site: 'all' },
}
const ORDERS = {
  visits: (a, b) => b.visits - a.visits || (a.last < b.last ? 1 : -1),
  last: (a, b) =>
    a.last === b.last ? b.visits - a.visits : a.last < b.last ? 1 : -1,
  first: (a, b) =>
    a.first === b.first ? b.visits - a.visits : a.first < b.first ? 1 : -1,
}

let choices = choicesFrom(DEFAULTS)
let words = ''
let errors = []
let isRead = false
let kinds = {}
let chosen

async function load(more) {
  $('refresh').disabled = true
  const { days, site } = choices
  const answer = await read('/api/errors', { days, site, ...more }).catch(
    (e) => ({ error: String(e) })
  )
  $('refresh').disabled = false
  isRead = true
  $('err').replaceChildren(
    ...(answer.error
      ? [el('div.err', {}, `Could not read Cloudflare: ${answer.error}`)]
      : [])
  )
  if (answer.readAt)
    $('foot').textContent =
      `Read ${ago(answer.readAt)} · ${answer.where === '--local' ? 'local store' : 'Cloudflare'}`
  errors = answer.errors ?? errors
  kinds = answer.kinds ?? kinds
  if (!errors.some((x) => x.key === chosen)) chosen = undefined
  draw()
  if (answer.isReading) load({ wants: 'settled' })
}

function choose(more, isAsked) {
  choices = { ...choices, ...more }
  keepChoices(choices, DEFAULTS)
  if (isAsked) load()
  else draw()
}

const isStatus = (status) => (x) =>
  status === 'all' || (status === 'open' ? isOpen(x) : x.status === status)
const isKind = (kind) => (x) => kind === 'all' || x.kind === kind
const placeOf = (x) => x.places.find((place) => place.isOurs)
const hasWords = (x) =>
  [
    x.message,
    ...x.messages.map((y) => y.name),
    ...x.places.map((y) => `${y.file} ${y.within} ${y.raw}`),
    ...x.pages.map((y) => y.name),
    ...x.running.map((y) => y.name),
    ...x.versions,
  ]
    .join('\n')
    .toLowerCase()
    .includes(words)

const listed = () =>
  errors
    .filter(isStatus(choices.status))
    .filter(isKind(choices.kind))
    .filter(hasWords)
    .sort(ORDERS[choices.sort])

const facet = (id, options, isAsked) =>
  $(id).replaceChildren(
    ...options.map(([value, label, count, level]) =>
      el(
        'button.f',
        {
          type: 'button',
          class: choices[id] === value ? 'on' : undefined,
          onclick: () => choose({ [id]: value }, isAsked),
        },
        level && el(`span.dot.${level}`),
        label,
        count !== undefined && el('span.n', {}, number(count))
      )
    )
  )

const kindOf = (x) => el('span.kind', { class: LEVELS[x.kind] }, x.kindName)

const card = (x) =>
  el(
    'button.card',
    {
      type: 'button',
      class:
        [x.key === chosen && 'sel', !isOpen(x) && 'done']
          .filter(Boolean)
          .join(' ') || undefined,
      onclick: () => open(x.key),
    },
    el(
      'div.top',
      {},
      x.status === 'new' && el('span.new'),
      kindOf(x),
      x.status === 'back' && el('span.chip.high', {}, 'came back'),
      el('span', {}, dayName(x.last)),
      el(
        'span.right',
        {},
        `${number(x.visits)} ${x.visits === 1 ? 'visit' : 'visits'}`
      )
    ),
    el('div.msg', {}, x.message),
    placeOf(x) && el('div.sub', {}, inFile(placeOf(x)))
  )

const box = (title, ...content) =>
  el('div.box', {}, el('h4', {}, title), content)

const place = (x) =>
  x.file
    ? el(
        'li',
        { class: x.isOurs ? 'ours' : undefined },
        el('div', {}, inFile(x)),
        x.code && el('code', {}, x.code)
      )
    : el('li', {}, el('div', {}, x.raw))

/** The places, those before and after ours folded in: libraries' */
function stack(title, places) {
  if (!places.length) return undefined
  return box(title, el('ol.places', {}, places.map(place)))
}

const counts = (title, list) =>
  list.length > 0 &&
  el(
    'div',
    {},
    el('b', {}, title),
    list
      .slice(0, 6)
      .map((x) => el('span.count', {}, x.name, el('i', {}, number(x.visits))))
  )

const stepOf = (step) => {
  const [seconds, ...what] = step.split(' ')
  return [Number(seconds), what.join(' ')]
}
function visit(x) {
  const steps = x.trail.map(stepOf)
  const last = steps.at(-1)?.[0] ?? 0
  return el(
    'details.raw',
    {},
    el(
      'summary',
      {},
      [
        dayName(x.day),
        `v${x.version}`,
        SITES[x.site],
        x.device,
        x.browser,
        x.os,
        x.country && regionName(x.country),
        x.page,
        x.times > 1 && `${number(x.times)}×`,
      ]
        .filter(Boolean)
        .join(' · ')
    ),
    el(
      'div.sub',
      {},
      [
        x.heap && `${number(x.heap)} MB of JavaScript in use`,
        x.memory && `${x.memory} GB of memory`,
        x.cores && `${x.cores} threads`,
      ]
        .filter(Boolean)
        .join(' · ')
    ),
    el(
      'ol.steps',
      {},
      steps.map(([seconds, what]) =>
        el('li', {}, el('span', {}, `${seconds - last} s`), what)
      )
    )
  )
}

/** Why the list is empty */
function whyNone() {
  if (!isRead) return 'Reading the errors from Cloudflare…'
  if (!errors.length) return 'No errors yet'
  return choices.status === 'open' && !errors.some(isOpen)
    ? 'Nothing open: all are marked fixed or ignored'
    : 'Nothing matches these filters'
}

function detail(x) {
  if (!x) return [el('div.empty', {}, errors.length > 0 && 'Select an error')]
  const set = (status) => () => mark(x, status)
  return [
    el(
      'div.dh',
      {},
      el('div.grow', {}, kindOf(x), el('h2.message', {}, x.message)),
      el('span.chip', {}, STATUSES[x.status])
    ),
    el(
      'div.meta',
      {},
      [
        `${number(x.visits)} ${x.visits === 1 ? 'visit' : 'visits'}`,
        x.times > x.visits && `${number(x.times)} times`,
        x.first === x.last
          ? dayName(x.last)
          : `${dayName(x.first)} – ${dayName(x.last)}`,
        x.versions.length > 1
          ? `v${x.versions[0]} – v${x.versions.at(-1)}`
          : `v${x.version}`,
        ...x.sites.map((y) => SITES[y.name]),
      ]
        .filter(Boolean)
        .map((text) => el('span.chip', {}, text))
    ),
    el(
      'div.ctx',
      {},
      stack(`Where (v${x.version})`, x.places),
      x.messages.length > 0 &&
        box(
          'Also as',
          el(
            'ul.words',
            {},
            x.messages.map((y) => el('li', {}, `${y.name} (${y.visits})`))
          )
        ),
      box(
        'In these visits',
        el(
          'div.kv',
          {},
          counts('Page', x.pages),
          counts('Running', x.running),
          counts('Browser', x.browsers),
          counts('System', x.systems),
          counts('Device', x.devices)
        )
      ),
      stack('React components', x.components),
      box('The last visits, with what led to it', x.cases.map(visit))
    ),
    el(
      'div.actions',
      {},
      isOpen(x)
        ? [
            el('button.btn.gold', { onclick: set('done') }, '✓ Mark fixed'),
            el('button.btn', { onclick: set('ignored') }, 'Ignore'),
          ]
        : el('button.btn', { onclick: set('new') }, 'Reopen'),
      el(
        'button.btn',
        {
          onclick: async () => {
            await navigator.clipboard.writeText(errorText(x))
            toast('Copied')
          },
        },
        'Copy as text'
      )
    ),
  ]
}

async function mark(x, status) {
  x.status = status
  draw()
  const answer = await fetch('/api/errors/state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: x.key, status }),
  }).then((r) => r.json())
  if (answer.error) toast(`Not kept: ${answer.error}`)
}

function open(key) {
  chosen = key
  $('app').classList.add('open')
  const x = errors.find((y) => y.key === key)
  if (x?.status === 'new') mark(x, 'seen')
  else draw()
  $('detail').scrollTop = 0
}

function draw() {
  const count = (is) => errors.filter(is).length
  facet('status', [
    ['open', 'Open', count(isOpen)],
    ...Object.entries(STATUSES).map(([status, label]) => [
      status,
      label,
      count(isStatus(status)),
    ]),
    ['all', 'All', errors.length],
  ])
  const inStatus = errors.filter(isStatus(choices.status))
  facet('kind', [
    ['all', 'All', inStatus.length],
    ...Object.entries(kinds).map(([kind, label]) => [
      kind,
      label,
      inStatus.filter(isKind(kind)).length,
      LEVELS[kind],
    ]),
  ])
  facet('site', [['all', 'Both sites'], ...Object.entries(SITES)], true)
  $('choices').replaceChildren(
    select(
      'Period',
      [
        ['1', 'Today'],
        ['7', '7 days'],
        ['30', '30 days'],
        ['90', '90 days'],
      ],
      choices.days,
      (days) => choose({ days }, true)
    ),
    select(
      'Order',
      [
        ['visits', 'Most visits'],
        ['last', 'Latest'],
        ['first', 'Newest kind'],
      ],
      choices.sort,
      (sort) => choose({ sort })
    )
  )
  const list = listed()
  $('cards').replaceChildren(
    ...(list.length ? list.map(card) : [el('div.empty.none', {}, whyNone())])
  )
  $('detail').replaceChildren(...detail(errors.find((x) => x.key === chosen)))
}

$('refresh').onclick = () => load({ wants: 'refresh' })
$('q').oninput = (e) => {
  words = e.target.value.trim().toLowerCase()
  draw()
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('app').classList.remove('open')
  if (e.target.matches('input, select') || e.metaKey || e.ctrlKey) return
  const list = listed()
  const at = list.findIndex((x) => x.key === chosen)
  const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key]
  if (step && list.length) {
    e.preventDefault()
    open(list[Math.max(0, Math.min(list.length - 1, at + step))].key)
  }
  const status = { d: 'done', i: 'ignored' }[e.key]
  if (status && list[at]) mark(list[at], status)
  if (e.key === '/') {
    e.preventDefault()
    $('q').focus()
  }
})

draw()
load()
setInterval(load, 15 * 60_000)
