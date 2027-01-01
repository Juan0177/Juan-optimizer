import { chart, ranking, topOf } from './charts.js'
import { errorsOf, markError } from './data.js'
import { CLOSED, isOpenError } from './errorStates.js'
import { errorText, inFile } from './errorText.js'
import { inbox, marked } from './inbox.js'
import {
  chip,
  copied,
  counted,
  dayName,
  el,
  flagOf,
  icon,
  nothing,
  number,
  PLACES,
  percent,
  regionName,
  select,
  toast,
} from './parts.js'

/** What each kind means for the player */
const LEVELS = {
  high: ['crash', 'died', 'start', 'storage'],
  middle: ['load', 'error', 'rejection'],
  low: ['logged', 'warned'],
}
const LEVEL_NAMES = { high: 'Broke', middle: 'Went wrong', low: 'Noted' }
const ICONS = {
  ...{ crash: 'crash', died: 'died', start: 'start', storage: 'data' },
  ...{ load: 'load', error: 'errors', rejection: 'rejection' },
  ...{ logged: 'logged', warned: 'other' },
}
const levelOf = ({ kind }) =>
  Object.keys(LEVELS).find((level) => LEVELS[level].includes(kind))
const SAYS = {
  done: 'Marked as fixed: it is back if a later version has it',
  notbug: 'Marked as not a bug',
  cantfix: 'Marked as one that can’t be fixed',
  unexplained: 'No cause found: it is back if a later version has it',
  seen: 'Open again',
}
/** Closed without a fix */
const isSetAside = (item) => !isOpenError(item) && item.status !== 'done'

const errorTile = (item, size = 16) =>
  el(
    'span.tile-icon',
    { class: `level-${levelOf(item)}`, title: item.kindName },
    icon(ICONS[item.kind], size)
  )
/** (a browser too old for the site's scripts tells none) */
const versionName = (version) => (version ? `v${version}` : 'No version')
const short = (list, most = 2) =>
  list.length > most
    ? `${list
        .slice(0, most)
        .map((x) => x.name)
        .join(', ')} +${list.length - most}`
    : list.map((x) => x.name).join(', ')

export const errorRow = (item, find = '') => [
  errorTile(item),
  el(
    'div.row-main',
    {},
    el(
      'div.row-top',
      {},
      el('b', {}, item.kindName),
      el('span', {}, short(item.pages, 1)),
      el('span.at-end', {}, counted(item.visits, 'visit'))
    ),
    el('p.mono', {}, marked(item.message, find)),
    el(
      'div.row-foot',
      {},
      item.status === 'back' &&
        chip('Came back', { icon: 'reopen', look: 'bad' }),
      el(
        'small',
        {},
        `${versionName(item.versions.at(-1))}, ${short(item.browsers)}`
      )
    )
  ),
]

function strip(item, all) {
  const fact = (name, label, value, more) =>
    el(
      'div.fact',
      {},
      icon(name, 20),
      el('span', {}, label),
      el('b', {}, value),
      more && el('small', {}, more)
    )
  const [first, last] = [item.versions[0], item.versions.at(-1)]
  return el(
    'div.strip',
    {},
    fact(
      'person',
      'Visits',
      number(item.visits),
      all && `${percent(item.visits / all)} of all`
    ),
    fact(
      'rejection',
      'Times',
      number(item.times),
      `in ${counted(item.visits, 'visit')}`
    ),
    fact(
      'timer',
      'Last seen',
      dayName(item.last),
      item.first === item.last
        ? 'That day only'
        : `First on ${dayName(item.first)}`
    ),
    fact(
      'trend',
      'Version',
      versionName(last),
      last &&
        (first === last ? 'In this one only' : `Since ${versionName(first)}`)
    ),
    fact(
      'link',
      'Site',
      item.sites.length > 1 ? 'Both sites' : PLACES[item.sites[0].name],
      item.sites.length > 1 &&
        item.sites
          .map(({ name, visits }) => `${PLACES[name]} ${visits}`)
          .join(', ')
    )
  )
}

function placePart(place, isOpen) {
  if (!place.around) return el('div.frame-line', {}, inFile(place))
  return el(
    'details.frame',
    { open: isOpen },
    el(
      'summary',
      {},
      icon('expand', 16),
      el('code', {}, place.file, el('b', {}, `:${place.line}`)),
      place.within && el('small', {}, `in ${place.within}`)
    ),
    el(
      'pre',
      {},
      place.around.map(([line, text]) =>
        el(
          'span.line',
          { class: line === place.line && 'at' },
          el('i', {}, line),
          text || ' '
        )
      )
    )
  )
}
/** Our own places with their lines; those of libraries between them folded */
function placesPart(places) {
  const groups = []
  for (const place of places) {
    const isOurs = !!place.isOurs
    if (!groups.length || groups.at(-1).isOurs !== isOurs)
      groups.push({ isOurs, its: [] })
    groups.at(-1).its.push(place)
  }
  let isFirst = true
  return groups.map(({ isOurs, its }) => {
    if (isOurs)
      return its.map((place) => {
        const isOpen = isFirst
        isFirst = false
        return placePart(place, isOpen)
      })
    return el(
      'details.folded',
      { open: groups.length === 1 },
      el(
        'summary',
        {},
        icon('expand', 16),
        `${counted(its.length, 'place')} in libraries`
      ),
      el(
        'pre',
        {},
        its.map((place) => (place.file ? inFile(place) : place.raw)).join('\n')
      )
    )
  })
}

const block = (title, ...content) =>
  el('section.block', {}, el('h3', {}, title), content)

/** About 1 GB for a page on a device with plenty: a 64-bit browser gives it 2 GB and more */
const isLittle = ({ limit, memory }) => limit < 1200 && memory >= 8

function casePart(its, isOpen) {
  const { day, browser, os, country, version, page, steps, times } = its
  const last = steps.at(-1)?.at
  const clock = (at) =>
    `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`
  return el(
    'details.case',
    { open: isOpen },
    el(
      'summary',
      {},
      icon('expand', 16),
      el('b', {}, `${browser} on ${os}`),
      el(
        'small',
        {},
        [
          `${flagOf(country)} ${country ? regionName(country) : ''}`.trim(),
          its.device,
          version && `v${version}`,
          dayName(day),
          times > 1 && `${times} times`,
          its.heap &&
            `${number(its.heap)} MB in use${its.limit ? ` of ${number(its.limit)}` : ''}`,
          isLittle(its) && 'probably a 32-bit browser',
        ]
          .filter(Boolean)
          .join(' · ')
      )
    ),
    el(
      'ol.steps',
      {},
      steps.map(({ at, kind, label }) =>
        el(
          'li',
          { class: kind === 'page' && 'to-page' },
          el('time', {}, clock(at)),
          icon({ page: 'page', run: 'run' }[kind] ?? 'click', 16),
          el('span', {}, label)
        )
      ),
      el(
        'li.broke',
        {},
        el('time', {}, last === undefined ? '' : 'then'),
        icon('errors', 16),
        el('span', {}, page ? `Broke on ${page}` : 'Broke')
      )
    )
  )
}

function daysChart(item, days) {
  const columns = item.days.map((visits, i) => {
    const day = new Date(Date.now() - (item.days.length - 1 - i) * 86_400_000)
      .toISOString()
      .slice(0, 10)
    return { day, name: dayName(day, { weekday: 'short' }), visits }
  })
  return chart({
    label: `Visits with it in the last ${days} days`,
    columns,
    series: [{ name: 'Visits with it', color: 'var(--bad)' }],
    of: ({ visits }) => [visits],
    format: number,
    top: topOf(Math.max(...item.days), 2),
  })
}

export function openErrors(root) {
  let all
  let source
  let ends = () => {}
  let of = ''
  const follow = (choices) => {
    const next = errorsOf(choices)
    if (next === source) return
    ends()
    source = next
    ends = source.follow(({ errors, visits }) => {
      all = visits
      its.show(errors)
    })
  }
  const page = {
    title: 'Errors',
    icon: 'errors',
    searchHint: 'Text, file, browser',
    pickHint: 'Pick an error to see where it comes from',
    defaults: {
      ...{ show: 'open', find: '', level: 'all', days: '30' },
      ...{ site: 'all', sort: 'visits', id: '' },
    },
    tabs: [
      ['open', 'Open', isOpenError],
      ['done', 'Fixed', ({ status }) => status === 'done'],
      ['closed', 'Closed', isSetAside],
      ['all', 'All', () => true],
    ],
    filters: (_, choices, choose) => {
      const { level, days, site, sort } = choices
      // (the period and the site are another answer of the server)
      if (of !== days + site) {
        of = days + site
        queueMicrotask(() => follow(choices))
      }
      return [
        select(
          'How bad',
          [['all', 'All levels'], ...Object.entries(LEVEL_NAMES)],
          level,
          (level) => choose({ level })
        ),
        select(
          'Period',
          [
            ['7', '7 days'],
            ['30', '30 days'],
            ['90', '90 days'],
          ],
          days,
          (days) => choose({ days })
        ),
        select(
          'Site',
          [['all', 'Both sites'], ...Object.entries(PLACES)],
          site,
          (site) => choose({ site })
        ),
        select(
          'Order',
          [
            ['visits', 'Most visits'],
            ['last', 'Latest'],
            ['worst', 'Worst first'],
          ],
          sort,
          (sort) => choose({ sort })
        ),
      ]
    },
    matches: (item, { level }) => level === 'all' || levelOf(item) === level,
    textOf: (item) =>
      [
        ...[item.message, item.kindName, item.key],
        ...item.messages.map((x) => x.name),
        ...[item.pages, item.browsers, item.systems, item.running]
          .flat()
          .map((x) => x.name),
        ...item.places.map((place) => place.file ?? place.raw),
        ...item.versions,
      ].join(' '),
    idOf: ({ key }) => key,
    sorted: (items, { sort, show }, wasNew) => {
      const kinds = Object.values(LEVELS).flat()
      const orders = {
        visits: (a, b) => b.visits - a.visits,
        last: (a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0),
        worst: (a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind),
      }
      const isNews = ({ key, status }) => status === 'back' || wasNew.has(key)
      const reasons = Object.keys(CLOSED)
      const groups = {
        open: (a, b) => isNews(b) - isNews(a),
        closed: (a, b) => reasons.indexOf(a.status) - reasons.indexOf(b.status),
      }
      return items.toSorted(
        (a, b) =>
          groups[show]?.(a, b) || orders[sort](a, b) || b.visits - a.visits
      )
    },
    groupOf: ({ key, status }, { show }, wasNew) => {
      if (show === 'closed') return CLOSED[status].name
      if (show !== 'open') return ''
      return status === 'back' || wasNew.has(key) ? 'New' : 'Still open'
    },
    row: (item, { find }) => errorRow(item, find),
    head: (item) =>
      el(
        'div.pane-title',
        {},
        errorTile(item, 20),
        el(
          'div',
          {},
          el('h2', {}, item.kindName),
          el(
            'p',
            {},
            short(item.pages) || 'On no page yet',
            el(
              'button.id',
              {
                ...{ type: 'button', title: 'Copy its key' },
                onclick: () => copied(item.key, 'Key copied'),
              },
              item.key
            ),
            !isOpenError(item) &&
              chip(CLOSED[item.status].name, {
                icon: CLOSED[item.status].icon,
                look: item.status === 'done' && 'good',
              }),
            item.status === 'back' &&
              chip('Came back in a later version', {
                ...{ icon: 'reopen', look: 'bad' },
              })
          )
        )
      ),
    body: (item) => {
      const who = [
        ['Browsers', item.browsers],
        ['Systems', item.systems],
        ['Devices', item.devices],
        ['Pages', item.pages],
        ['While running', item.running],
      ].filter(([, list]) => list.length)
      return [
        el('p.message.mono', {}, item.message),
        item.messages.length > 0 &&
          el(
            'details.folded',
            {},
            el('summary', {}, icon('expand', 16), 'The same in other words'),
            ranking(item.messages)
          ),
        el(
          'div.report',
          {},
          strip(item, all),
          el(
            'div.part',
            {},
            block(
              'Where in the source',
              item.places.length
                ? el('div.places', {}, placesPart(item.places))
                : el(
                    'p.note',
                    {},
                    'It came without a stack: a file that did not load or a tab that died has none.'
                  )
            ),
            item.cases.length > 0 &&
              block(
                'What they did before',
                el(
                  'div.places',
                  {},
                  item.cases.map((its, i) => casePart(its, i === 0))
                )
              ),
            block(
              'Who it hits',
              el(
                'div.whos',
                {},
                who.map(([title, list]) =>
                  el(
                    'div',
                    {},
                    el('h4', {}, title),
                    ranking(list.slice(0, 6), item.visits)
                  )
                )
              )
            ),
            item.first !== item.last &&
              block('On each day', daysChart(item, item.days.length)),
            item.components.length > 0 &&
              el(
                'details.folded',
                {},
                el('summary', {}, icon('expand', 16), 'Components it was in'),
                el('div.places', {}, placesPart(item.components))
              )
          )
        ),
      ]
    },
    actions: (item) => [
      ...(isOpenError(item)
        ? Object.entries(CLOSED).map(([status, { name, ...its }]) => ({
            ...{ ...its, text: name, status },
            ...(status === 'done' && { icon: 'check', look: 'main' }),
          }))
        : [{ text: 'Open again', icon: 'reopen', keys: 'O', status: 'seen' }]),
      {
        ...{ text: 'Copy', icon: 'copy', keys: 'C' },
        title: 'Copy all of it as text, to paste it in a chat',
        run: () => copied(errorText(item), 'Error copied'),
      },
    ],
    mark: (item, status) => markError(source, item.key, status),
    told: (_, status, undo) => toast(SAYS[status] ?? 'Marked', undo),
    nothing: ({ show, find, level }) =>
      find || level !== 'all'
        ? nothing('search', 'Nothing found', 'Try fewer words or another tab.')
        : show === 'open'
          ? nothing(
              'done',
              'No open errors',
              'All of this period are fixed or closed.'
            )
          : nothing('done', 'None here'),
  }
  const its = inbox(root, page)
  follow({
    ...page.defaults,
    ...Object.fromEntries(new URLSearchParams(location.search)),
  })
  return () => {
    ends()
    its.close()
  }
}
