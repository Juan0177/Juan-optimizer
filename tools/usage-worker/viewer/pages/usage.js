import {
  $,
  ago,
  choicesFrom,
  dayName,
  duration,
  el,
  hideTip,
  keepChoices,
  languageName,
  number,
  percent,
  read,
  regionName,
  SITES,
  segmented,
  select,
  showTip,
  withTip,
} from './parts.js'

const DEFAULTS = {
  ...{ days: '30', site: 'all', visitors: 'all' },
  ...{ device: 'all', lang: 'all' },
}
const PERIODS = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
  ['0', 'All'],
]
const NEW = 'var(--series-2)'
const KNOWN = 'var(--series-1)'
/** Rows of a list before "show all" */
const LISTED = 8

let choices = choicesFrom(DEFAULTS)
let shown

async function load(more) {
  $('page').classList.add('busy')
  const asked = choices
  const answer = await read('/api/usage', { ...choices, ...more }).catch(
    (e) => ({ error: String(e) })
  )
  if (asked !== choices) return
  $('page').classList.remove('busy')
  $('err').replaceChildren(
    ...(answer.error
      ? [el('div.err', {}, `Could not read Cloudflare: ${answer.error}`)]
      : [])
  )
  if (answer.readAt)
    $('foot').textContent =
      `Read ${ago(answer.readAt)} · ${answer.where === '--local' ? 'local store' : 'Cloudflare'}`
  if (answer.numbers) {
    shown = answer.numbers
    draw()
  } else if (!shown) $('page').replaceChildren()
  if (answer.isReading) load({ wants: 'settled' })
}

function choose(more) {
  choices = { ...choices, ...more }
  keepChoices(choices, DEFAULTS)
  drawChoices()
  load()
}

function drawChoices() {
  const isAll = choices.days === '0'
  const only = isAll
    ? { disabled: '', title: 'Only known of the last 90 days' }
    : {}
  const langs = shown?.langs ?? []
  $('choices').replaceChildren(
    segmented('Period', PERIODS, choices.days, (days) => choose({ days })),
    select(
      'Site',
      [['all', 'Both sites'], ...Object.entries(SITES)],
      choices.site,
      (site) => choose({ site })
    ),
    select(
      'Visitors',
      [
        ['all', 'All visitors'],
        ['new', 'New visitors'],
        ['known', 'Back again'],
      ],
      isAll ? 'all' : choices.visitors,
      (visitors) => choose({ visitors }),
      only
    ),
    select(
      'Device',
      [
        ['all', 'All devices'],
        ['desktop', 'Computers'],
        ['phone', 'Phones'],
        ['tablet', 'Tablets'],
      ],
      isAll ? 'all' : choices.device,
      (device) => choose({ device }),
      only
    ),
    select(
      "The browser's language",
      [
        ['all', 'All languages'],
        ...[...new Set([...langs, choices.lang])]
          .filter((lang) => lang && lang !== 'all')
          .map((lang) => [lang, languageName(lang)]),
      ],
      isAll ? 'all' : choices.lang,
      (lang) => choose({ lang }),
      only
    ),
    el(
      'button.btn.right',
      {
        type: 'button',
        title: 'Read Cloudflare again',
        onclick: () => load({ wants: 'refresh' }),
      },
      '↻ Refresh'
    )
  )
}

/** A section with its heading, which the sidebar links to */
const section = (id, title, note, ...content) =>
  el(
    'section',
    { id },
    el('h2', {}, title),
    note && el('p.note', {}, note),
    content
  )

const cell = (content, props) => el('td', props, content)
const table = (heads, rows) =>
  el(
    'div.box.scroll',
    {},
    el(
      'table.numbers',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          heads.map((x) => el('th', {}, x))
        )
      ),
      el('tbody', {}, rows)
    )
  )

/** A share as a bar with its number at the end */
const bar = (part, text = percent(part)) =>
  el(
    'div.share',
    {},
    el(
      'div.track',
      {},
      el('div.fill', { style: { width: `${Math.min(1, part) * 100}%` } })
    ),
    el('span', {}, text)
  )

function tiles({ headline: now, before, days }) {
  const period = days.length === 1 ? 'day' : `${days.length} days`
  const change = (name, isShare, isGoodUp = true) => {
    const old = before?.[name]
    if (!old || now[name] === undefined) return undefined
    const by = isShare ? (now[name] - old) * 100 : (now[name] / old - 1) * 100
    const size = isShare ? Math.abs(by).toFixed(1) : number(Math.abs(by))
    if (Number(size) === 0)
      return el('div.delta', {}, `As in the ${period} before`)
    const isUp = by > 0
    return el(
      'div.delta',
      { class: isUp === isGoodUp ? 'good' : 'bad' },
      `${isUp ? '▲' : '▼'} ${size}${isShare ? ' points' : '%'}`,
      el('span', {}, ` on the ${period} before`)
    )
  }
  const tile = (label, value, sub, delta) =>
    el(
      'div.tile',
      {},
      el('div.label', {}, label),
      el('div.value', {}, value),
      sub && el('div.sub', {}, sub),
      delta
    )
  return el(
    'div.tiles',
    {},
    tile(
      'Visits',
      number(now.visits),
      `${number(now.visits / days.length)} a day`,
      change('visits')
    ),
    tile(
      'Visitors a day',
      number(now.perDay),
      now.perWeek && `${number(now.perWeek)} a week`,
      change('perDay')
    ),
    tile(
      'New visitors',
      number(now.newcomers),
      now.visits > 0 && `${percent(now.newcomers / now.visits)} of the visits`,
      change('newcomers')
    ),
    tile(
      'Usual visit',
      duration(now.seconds),
      'in use; half are longer',
      change('seconds')
    ),
    tile(
      'Ran something',
      percent(now.ran),
      'of the visits',
      change('ran', true)
    ),
    tile(
      'Broke',
      percent(now.broke),
      'crashed, froze or did not start',
      change('broke', true, false)
    )
  )
}

/** Days, or weeks of them when there are too many for a column each */
function columnsOf(days) {
  if (days.length <= 120)
    return days.map((x) => ({
      ...x,
      name: dayName(x.day, { weekday: 'short' }),
    }))
  const weeks = Map.groupBy(days, (_, i) =>
    Math.floor((i - (days.length % 7) + 7) / 7)
  )
  return [...weeks.values()].map((its) => ({
    day: its[0].day,
    name: `${dayName(its[0].day)} – ${dayName(its.at(-1).day)}`,
    visits: its.reduce((sum, x) => sum + x.visits, 0),
    newcomers: its.reduce((sum, x) => sum + x.newcomers, 0),
  }))
}

/** A round number over the highest column, with a round half */
function topOf(highest) {
  const least = Math.max(highest, 4)
  const unit = 10 ** Math.floor(Math.log10(least))
  return [1, 2, 3, 4, 6, 8, 10].map((x) => x * unit).find((x) => x >= least)
}

function chart({ days, isAll }) {
  const columns = columnsOf(days)
  const isWeeks = columns.length < days.length
  const top = topOf(Math.max(...columns.map((x) => x.visits)))
  const linesOf = (x) => [
    [number(x.visits - x.newcomers), 'back again', KNOWN],
    [number(x.newcomers), 'new', NEW],
    [number(x.visits), 'visits'],
  ]
  const last = columns.length - 1
  const titleOf = (i) =>
    i === last ? `${columns[i].name} (so far)` : columns[i].name
  const marks = columns.map((x) => {
    const height = (n) => ({ height: `${(n / top) * 100}%` })
    return el(
      'div.column',
      {},
      x.newcomers > 0 && el('div.fresh', { style: height(x.newcomers) }),
      x.visits > x.newcomers &&
        el('div.known', { style: height(x.visits - x.newcomers) })
    )
  })
  let at
  const point = (i, place) => {
    marks[at]?.classList.remove('on')
    at = i
    if (i === undefined) return hideTip()
    marks[i].classList.add('on')
    const { left, top } = marks[i].getBoundingClientRect()
    showTip(titleOf(i), linesOf(columns[i]), place ?? { x: left, y: top })
  }
  const plot = el(
    'div.plot',
    {
      tabindex: 0,
      role: 'img',
      'aria-label': `Visits per ${isWeeks ? 'week' : 'day'}; the arrow keys go through them`,
      onpointermove: (e) => {
        const { left, width } = plot.getBoundingClientRect()
        const i = Math.floor(((e.clientX - left) / width) * columns.length)
        point(Math.max(0, Math.min(last, i)), { x: e.clientX, y: e.clientY })
      },
      onpointerleave: () => point(undefined),
      onfocus: () => point(at ?? last),
      onblur: () => point(undefined),
      onkeydown: (e) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
        if (!by) return
        e.preventDefault()
        point(Math.max(0, Math.min(last, (at ?? last) + by)))
      },
    },
    marks
  )
  const dates = columns.filter(
    (_, i) => i % Math.ceil(columns.length / 6) === 0
  )
  return section(
    'visits',
    `Visits per ${isWeeks ? 'week' : 'day'}`,
    isAll && 'Days go by UTC.',
    el(
      'div.box',
      {},
      el(
        'div.legend',
        {},
        el('span', {}, el('i', { style: { background: KNOWN } }), 'Back again'),
        el('span', {}, el('i', { style: { background: NEW } }), 'New')
      ),
      el(
        'div.chart',
        {},
        el(
          'div.scale',
          {},
          [top, top / 2, 0].map((n) => el('span', {}, number(n)))
        ),
        plot,
        el(
          'div.dates',
          {},
          dates.map((x) =>
            el(
              'span',
              {
                style: {
                  left: `${(columns.indexOf(x) / columns.length) * 100}%`,
                },
              },
              dayName(x.day)
            )
          )
        )
      ),
      el(
        'details.raw',
        {},
        el('summary', {}, 'As a table'),
        table(
          [isWeeks ? 'Week' : 'Day', 'Visits', 'Back again', 'New'],
          columns
            .toReversed()
            .map((x) =>
              el(
                'tr',
                {},
                cell(x.name),
                cell(number(x.visits)),
                cell(number(x.visits - x.newcomers)),
                cell(number(x.newcomers))
              )
            )
        )
      )
    )
  )
}

const pages = ({ pages }) =>
  section(
    'pages',
    'Pages',
    'In how many of the visits each was opened, and the time in use there in a visit.',
    table(
      ['Page', 'Visits', '', 'Opened', 'Time there'],
      pages.map((x) =>
        el(
          'tr',
          { class: x.visits ? undefined : 'none' },
          cell(x.label),
          cell(number(x.visits)),
          cell(bar(x.share), { class: 'wide' }),
          cell(x.times ? `${number(x.times)}×` : '–'),
          cell(x.visits ? duration(x.seconds / x.visits) : '–')
        )
      )
    )
  )

const ENDS = [
  ['done', 'Finished', 'var(--series-1)'],
  ['stopped', 'Stopped by hand', 'var(--quiet-1)'],
  ['open', 'Page left meanwhile', 'var(--quiet-2)'],
  ['failed', 'Failed', 'var(--critical)'],
]
const runs = ({ runs, isAll, seen }) =>
  section(
    'runs',
    'Runs',
    `How they end, how long the finished ones take and why others fail${isAll ? `; the times since ${dayName(seen)}` : ''}. Team variants start KQM runs of their own.`,
    el(
      'div.legend',
      {},
      ENDS.map(([, label, color]) =>
        el('span', {}, el('i', { style: { background: color } }), label)
      )
    ),
    table(
      [
        ...['Run', 'Visits', 'Started', '', 'Finished', 'Stopped', 'Left'],
        ...['Failed', 'Usual time', 'Slowest 10%'],
      ],
      runs.map((x) => {
        const part = (n) => (x.started ? n / x.started : 0)
        const ends = el(
          'div.ends',
          { tabindex: x.started ? 0 : undefined },
          ENDS.filter(([end]) => x[end]).map(([end, , background]) =>
            el('i', { style: { background, flexGrow: x[end] } })
          )
        )
        return el(
          'tr',
          { class: x.started ? undefined : 'none' },
          cell([
            x.label,
            x.whys.length > 0 &&
              el(
                'div.sub',
                {},
                x.whys.map((why) => `${why.label} ${why.times}×`).join(' · ')
              ),
          ]),
          cell(number(x.visits)),
          cell(number(x.started)),
          cell(
            x.started
              ? withTip(
                  ends,
                  x.label,
                  ENDS.map(([end, label, color]) => [
                    `${number(x[end])} (${percent(part(x[end]))})`,
                    label,
                    color,
                  ])
                )
              : '',
            { class: 'wide' }
          ),
          ...ENDS.slice(0, 3).map(([end]) => cell(percent(part(x[end])))),
          cell(percent(part(x.failed)), {
            class: part(x.failed) > 0.05 ? 'bad' : undefined,
          }),
          cell(duration(x.usual)),
          cell(x.slow === undefined ? '–' : `over ${duration(x.slow)}`)
        )
      })
    )
  )

/** Names with a bar each; the ones nobody used are named at the end */
function ranking(items, title) {
  const used = items.filter((x) => x.visits)
  const unused = items.filter((x) => !x.visits)
  const most = Math.max(0.01, ...used.map((x) => x.share))
  const row = (x) =>
    withTip(
      el(
        'div.row',
        { tabindex: 0 },
        el('span.name', {}, x.label),
        el(
          'div.track',
          {},
          el('div.fill', { style: { width: `${(x.share / most) * 100}%` } })
        ),
        el('span.n', {}, percent(x.share))
      ),
      x.label,
      [
        [number(x.visits), 'visits'],
        [percent(x.share), 'of the visits'],
        ...(x.times > x.visits ? [[`${number(x.times)}×`, 'in all']] : []),
      ]
    )
  return el(
    'div.box',
    {},
    el('h4', {}, title),
    used.slice(0, LISTED).map(row),
    used.length > LISTED &&
      el(
        'details.raw',
        {},
        el('summary', {}, `${used.length - LISTED} more`),
        used.slice(LISTED).map(row)
      ),
    unused.length > 0 &&
      el(
        'p.unused',
        {},
        el('b', {}, used.length ? 'Not used: ' : 'Nobody used '),
        unused.map((x) => x.label).join(', ')
      ),
    !items.length && el('p.unused', {}, 'Nothing yet')
  )
}

const features = ({ uses }) =>
  section(
    'features',
    'Features',
    'In how many of the visits each was used, or its window opened.',
    el(
      'div.boxes',
      {},
      uses.map(({ group, uses }) => ranking(uses, group))
    )
  )

const languages = ({ languages, isAll, seen }) =>
  section(
    'languages',
    'Languages',
    `The language of the visitors' browsers, and what the site showed them${isAll ? ` since ${dayName(seen)}` : ''}.`,
    table(
      [
        ...['Browser in', 'Visits', 'Sees the site in it', ''],
        ...['In English', 'In another', 'Translated by the browser'],
      ],
      languages.map((x) =>
        el(
          'tr',
          {},
          cell([
            x.name ? languageName(x.name) : 'Not told',
            !x.isOnSite && x.name && el('span.chip', {}, 'not on the site'),
          ]),
          cell(number(x.visits)),
          cell(number(x.inOwn)),
          cell(bar(x.inOwn / x.visits), { class: 'wide' }),
          cell(number(x.inEnglish)),
          cell(number(x.inOther)),
          cell(number(x.translated))
        )
      )
    )
  )

function newcomers({ path, isAll, seen }) {
  const steps = [
    ['Came for the first time', path.visits],
    ['Stayed over 10 seconds', path.visits - path.left],
    ['Added data', path.data],
    ['Made or opened a team', path.team],
    ['Ran something', path.run],
  ]
  return section(
    'newcomers',
    'New visitors',
    `How far they get in their first visit${isAll ? ` since ${dayName(seen)}` : ''}. ${number(path.back)} came back on another day for the first time.`,
    el(
      'div.box.path',
      {},
      steps.map(([label, count]) => {
        const part = path.visits ? count / path.visits : 0
        return el(
          'div.row',
          {},
          el('span.name', {}, label),
          el(
            'div.track',
            {},
            el('div.fill', { style: { width: `${part * 100}%` } })
          ),
          el('span.n', {}, number(count)),
          el('span.n', {}, percent(part))
        )
      })
    )
  )
}

const DEVICES = { desktop: 'Computer', phone: 'Phone', tablet: 'Tablet' }
const places = ({ facts }) => {
  const list = (fact, title, nameOf = (name) => name) =>
    ranking(
      facts[fact].map((x) => ({ ...x, label: nameOf(x.name) || 'Not told' })),
      title
    )
  return section(
    'places',
    'From where and on what',
    undefined,
    el(
      'div.boxes',
      {},
      list('country', 'Countries', (code) => code && regionName(code)),
      list('source', 'Came from', (site) => site || 'No link'),
      list('device', 'Devices', (device) => DEVICES[device]),
      list('os', 'Systems'),
      list('browser', 'Browsers'),
      list('version', 'Versions of the app')
    )
  )
}

const errors = ({ problems, headline }) =>
  section(
    'errors',
    'Errors',
    undefined,
    table(
      ['Kind', 'Visits', '', 'Times'],
      problems.map((x) =>
        el(
          'tr',
          { class: x.visits ? undefined : 'none' },
          cell(x.label),
          cell(number(x.visits)),
          cell(bar(headline.visits ? x.share : 0), { class: 'wide' }),
          cell(x.times ? `${number(x.times)}×` : '–')
        )
      )
    ),
    el(
      'a.btn',
      {
        href: `/errors?${new URLSearchParams({
          ...{ days: choices.days === '0' ? '90' : choices.days },
          site: choices.site,
        })}`,
      },
      'See each error →'
    )
  )

function draw() {
  drawChoices()
  const parts = shown.headline.visits
    ? [
        ...[tiles, chart, pages, runs, features],
        ...[languages, newcomers, places, errors],
      ].map((part) => part(shown))
    : [el('div.empty.none', {}, 'No visits in this choice yet')]
  const open = [...document.querySelectorAll('#page details')].map(
    (x) => x.open
  )
  $('page').replaceChildren(...parts)
  // (what was unfolded stays so when newer numbers come in)
  for (const [i, x] of [...$('page').querySelectorAll('details')].entries())
    x.open = open[i] ?? false
  $('sections').replaceChildren(
    ...parts
      .filter((x) => x.id)
      .map((x) =>
        el('a.f', { href: `#${x.id}` }, x.querySelector('h2').textContent)
      )
  )
}

drawChoices()
load()
setInterval(load, 15 * 60_000)
