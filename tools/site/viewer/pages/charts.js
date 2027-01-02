import {
  button,
  card,
  dayName,
  el,
  hideTip,
  icon,
  number,
  percent,
  segmented,
  showTip,
  withTip,
} from './parts.js'

const DAY = 86_400_000
export const KNOWN = { name: 'Back again', color: 'var(--series-1)' }
export const NEW = { name: 'New', color: 'var(--series-2)' }

/** The days in front of those counted: a week looks like a week from its first day on */
export function padded(days, count) {
  const first = Date.parse(days[0].day)
  const missing = Math.max(0, count - days.length)
  return [
    ...Array.from({ length: missing }, (_, i) => ({
      day: new Date(first - (missing - i) * DAY).toISOString().slice(0, 10),
      isBefore: true,
    })),
    ...days,
  ]
}

const sumOf = (list, name) => list.reduce((sum, x) => sum + (x[name] ?? 0), 0)
/** What a day has of each visit, and no sum of them */
const OF_A_VISIT = ['seconds', 'ran', 'broke', 'pages', 'left', 'toApp']
/** Days, or weeks of them when there are too many for a column each */
export function columnsOf(days) {
  if (days.length <= 120)
    return days.map((x) => ({
      ...x,
      name: dayName(x.day, { weekday: 'short' }),
    }))
  const weeks = Map.groupBy(days, (_, i) =>
    Math.floor((i - (days.length % 7) + 7) / 7)
  )
  return [...weeks.values()].map((its) => {
    const visits = sumOf(its, 'visits')
    /** A usual value of the days' own, by their visits */
    const mean = (name) =>
      visits &&
      its.reduce((sum, x) => sum + (x[name] ?? 0) * x.visits, 0) / visits
    return {
      day: its[0].day,
      name: `${dayName(its[0].day)} to ${dayName(its.at(-1).day)}`,
      isWeek: true,
      visits,
      newcomers: sumOf(its, 'newcomers'),
      runs: sumOf(its, 'runs'),
      visitors: sumOf(its, 'visitors') / its.length,
      ...Object.fromEntries(OF_A_VISIT.map((name) => [name, mean(name)])),
    }
  })
}

/** A round number over the highest column, with a round half */
export function topOf(highest, least = 4) {
  const over = Math.max(highest, least)
  const unit = 10 ** Math.floor(Math.log10(over))
  return [1, 1.2, 1.6, 2, 3, 4, 6, 8, 10]
    .map((x) => Math.round(x * unit * 10) / 10)
    .find((x) => x >= over)
}
const TIMES = [10, 20, 40, 60, 120, 240, 600, 1200, 2400, 3600]
/** The same for seconds: round in minutes over a minute */
export const topTime = (highest) =>
  TIMES.find((x) => x >= highest) ?? topOf(highest / 3600, 2) * 3600

/**
 * Columns over time. `columns`: { day, or `mark` for the axis, name, isBefore }; `series`: [{ name, color }], stacked from
 * the bottom up; `of(column)`: a value for each; `format`: how a value reads; `top`: the axis'.
 */
export function chart({ label, columns, series, of, format, top, more }) {
  const last = columns.length - 1
  const heights = columns.map((x) => (x.isBefore ? [] : of(x)))
  const marks = columns.map((x, i) =>
    el(
      'div.column',
      { class: x.isBefore ? 'before' : undefined },
      heights[i]
        .map(
          (value, j) =>
            value > 0 &&
            el('div', {
              style: {
                height: `${(value / top) * 100}%`,
                background: series[j].color,
              },
            })
        )
        .toReversed()
    )
  )
  const linesOf = (i) => {
    if (columns[i].isBefore) return [['–', 'not counted yet']]
    const values = heights[i]
    return [
      ...series
        .map(({ name, color }, j) => [
          format(values[j] ?? 0),
          name.toLowerCase(),
          series.length > 1 && color,
        ])
        .toReversed(),
      ...(more?.(columns[i]) ?? []),
    ]
  }
  let at
  const point = (i, place) => {
    marks[at]?.classList.remove('on')
    at = i
    if (i === undefined) return hideTip()
    marks[i].classList.add('on')
    const { left, top } = marks[i].getBoundingClientRect()
    const { name } = columns[i]
    showTip(
      i === last && columns[i].day ? `${name}, so far` : name,
      linesOf(i),
      place ?? { x: left, y: top }
    )
  }
  const plot = el(
    'div.plot',
    {
      ...{ tabindex: 0, role: 'img' },
      'aria-label': `${label}; the arrow keys go through them`,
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
  const every = Math.ceil(columns.length / 7)
  return el(
    'div.chart',
    {},
    el(
      'div.scale',
      {},
      [top, top / 2, 0].map((n) => el('span', {}, format(n).replace('.0', '')))
    ),
    plot,
    el(
      'div.dates',
      {},
      columns.map(
        (x, i) =>
          (last - i) % every === 0 &&
          el(
            'span',
            { style: { left: `${((i + 0.5) / columns.length) * 100}%` } },
            x.mark ?? dayName(x.day)
          )
      )
    )
  )
}

export const legend = (series) =>
  el(
    'div.legend',
    {},
    series.map(({ name, color }) =>
      el('span', {}, el('i', { style: { background: color } }), name)
    )
  )

/** A few values in a row, small: how it went on */
export function spark(values, color = 'var(--series-1)') {
  const top = Math.max(...values, 1e-9)
  return el(
    'span.spark',
    { 'aria-hidden': 'true' },
    values.map((value) =>
      el('i', {
        class: value ? undefined : 'none',
        style: value
          ? {
              height: `${Math.max(12, (value / top) * 100)}%`,
              background: color,
            }
          : {},
      })
    )
  )
}

/** A share as a bar with its number at the end */
export const bar = (part, text = percent(part), color) =>
  el(
    'div.share',
    {},
    el(
      'div.track',
      {},
      el('div.fill', {
        style: {
          width: `${Math.min(1, part) * 100}%`,
          ...(color && { background: color }),
        },
      })
    ),
    el('span', {}, text)
  )

/** How a whole is made up, in one bar: [{ name, value, color }] */
export function split(parts, label) {
  const whole = parts.reduce((sum, { value }) => sum + value, 0)
  return el(
    'div.split',
    { role: 'img', 'aria-label': label, tabindex: 0 },
    parts
      .filter(({ value }) => value > 0)
      .map(({ name, value, color }) =>
        withTip(el('i', { style: { flex: value, background: color } }), label, [
          [
            `${number(value)} (${percent(value / whole)})`,
            name.toLowerCase(),
            color,
          ],
        ])
      )
  )
}

/** Names with how many visits each has: [{ name, visits, picture? }] */
export const ranking = (list, whole = Math.max(...list.map((x) => x.visits))) =>
  el(
    'ul.ranking',
    {},
    list.map(({ name, visits, picture }) =>
      el(
        'li',
        {},
        el('span.name', { title: name }, picture, name),
        el(
          'div.track',
          {},
          el('div.fill', { style: { width: `${(visits / whole) * 100}%` } })
        ),
        el('span.num', {}, number(visits))
      )
    )
  )

export const folded = (title, ...content) =>
  el(
    'details.folded.after',
    {},
    el('summary', {}, icon('expand', 16), title),
    content
  )
/** A ranking as a card of its own (`head`: its title, or all of `card`), all after the first ones folded */
export const rankingCard = (head, list, most = 10) =>
  card(
    typeof head === 'string' ? { title: head } : head,
    ranking(list.slice(0, most)),
    list.length > most &&
      folded(
        `${list.length - most} more`,
        ranking(list.slice(most), list[0].visits)
      )
  )

/** A few things side by side: `its`: [what stands over each, it]; `lines`: [name, show(it)] */
export const compared = (its, lines) =>
  el(
    'table.numbers.compared',
    {},
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th'),
        its.map(([head]) => el('th', {}, head))
      )
    ),
    el(
      'tbody',
      {},
      lines.map(([name, show]) =>
        el(
          'tr',
          {},
          el('td.text', {}, name),
          its.map(([, it]) => el('td', {}, show(it)))
        )
      )
    )
  )

/**
 * A table whose heads sort it. `columns`: [{ name, of(row): value to sort by, show(row): content,
 * isWide, isText }]; `most`: rows before "Show all"
 */
export function sortable(
  columns,
  rows,
  { by, most = Number.POSITIVE_INFINITY }
) {
  let sorted = { by, isDown: true }
  let isWhole = rows.length <= most + 2
  const body = el('tbody')
  const heads = el('tr')
  const all = button({ text: `Show all ${rows.length}`, look: 'quiet' }, () => {
    isWhole = true
    all.remove()
    draw()
  })
  const lookOf = ({ isText, isWide }) =>
    (isText && 'text') || (isWide && 'wide') || undefined
  const draw = () => {
    const { of } = columns[sorted.by]
    const order = (a, b) => {
      const [x, y] = [of(a) ?? -1, of(b) ?? -1]
      return typeof x === 'string' ? x.localeCompare(y) : y - x
    }
    const list = rows.toSorted(order)
    if (!sorted.isDown) list.reverse()
    heads.replaceChildren(
      ...columns.map((column, i) =>
        el(
          'th',
          {
            class: lookOf(column),
            'aria-sort':
              i === sorted.by && (sorted.isDown ? 'descending' : 'ascending'),
          },
          el(
            'button',
            {
              type: 'button',
              onclick: () => {
                sorted = {
                  by: i,
                  isDown: i === sorted.by ? !sorted.isDown : true,
                }
                draw()
              },
            },
            column.name,
            i === sorted.by && icon(sorted.isDown ? 'down' : 'up', 14)
          )
        )
      )
    )
    body.replaceChildren(
      ...list.slice(0, isWhole ? undefined : most).map((row) =>
        el(
          'tr',
          {},
          columns.map((column) =>
            el('td', { class: lookOf(column) }, column.show(row))
          )
        )
      )
    )
  }
  draw()
  return el(
    'div.scroll',
    {},
    el('table.numbers', {}, el('thead', {}, heads), body),
    !isWhole && all
  )
}

/** The same numbers as a chart or as a table */
export function withTable(title, drawChart, drawTable) {
  const at = el('div')
  const choice = el('div.as')
  const show = (as) => {
    choice.replaceChildren(
      segmented(
        title,
        [
          ['chart', 'Chart', undefined, 'usage'],
          ['table', 'Table', undefined, 'logged'],
        ],
        as,
        show
      )
    )
    at.replaceChildren(as === 'chart' ? drawChart() : drawTable())
  }
  show('chart')
  return [choice, at]
}
