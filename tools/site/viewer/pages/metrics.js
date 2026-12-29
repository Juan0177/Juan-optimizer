// The figures of the usage: a tile for each, and the chart that shows it day by day
import {
  chart,
  columnsOf,
  KNOWN,
  legend,
  NEW,
  padded,
  sortable,
  spark,
  topOf,
  topTime,
  withTable,
} from './charts.js'
import { card, dayName, duration, el, icon, number, percent } from './parts.js'

const one = (name, color = KNOWN.color) => [{ name, color }]
const topShare = (highest) => Math.min(1, topOf(highest * 100, 1) / 100)
/** `of`: a day's value, or its parts; `now`: the period's, where it goes by another name */
const METRICS = {
  visits: {
    ...{ label: 'Visits', icon: 'usage', format: number },
    series: [KNOWN, NEW],
    of: (x) => [x.visits - x.newcomers, x.newcomers],
    sub: ({ visits }, days) =>
      days.length > 1
        ? `${number(visits / days.length)} a day`
        : 'today so far',
  },
  visitors: {
    ...{ label: 'Visitors a day', icon: 'person', format: number },
    now: 'perDay',
    series: one('Visitors'),
    of: (x) => [x.visitors],
    sub: ({ perWeek }, days) =>
      perWeek ? `${number(perWeek)} a week` : days.length < 2 && 'today so far',
  },
  newcomers: {
    ...{ label: 'New visitors', icon: 'newcomer', format: number },
    series: one('New visitors', NEW.color),
    of: (x) => [x.newcomers],
    sub: ({ newcomers, visits }) =>
      visits > 0 && `${percent(newcomers / visits)} of the visits`,
  },
  seconds: {
    ...{ label: 'Usual visit', icon: 'timer', format: duration },
    series: one('A usual visit'),
    topOf: topTime,
    of: (x) => [x.seconds ?? 0],
    sub: () => 'half stay longer',
  },
  ran: {
    ...{ label: 'Ran something', icon: 'run', format: percent },
    ...{ isShare: true, topOf: topShare },
    series: one('Ran something'),
    of: (x) => [x.ran],
    sub: () => 'of the visits',
  },
  broke: {
    ...{ label: 'Broke', icon: 'errors', format: percent },
    ...{ isShare: true, topOf: topShare, isBad: true },
    series: one('Broke', 'var(--bad)'),
    of: (x) => [x.broke],
    sub: () => 'crashed or never started',
  },
}
export const isMetric = (name) => name in METRICS

/** How a figure changed on the days before */
function change(metric, now, before) {
  const old = before?.[metric]
  const { isShare, isBad } = METRICS[metric]
  if (!old || now === undefined) return undefined
  const by = isShare ? (now - old) * 100 : (now / old - 1) * 100
  const size = isShare ? Math.abs(by).toFixed(1) : number(Math.abs(by))
  if (Number(size) === 0) return el('span.delta', {}, 'as before')
  const isUp = by > 0
  return el(
    'span.delta',
    {
      class: isUp === !isBad ? 'good' : 'bad',
      title: 'Compared with as many days before',
    },
    icon(isUp ? 'up' : 'down', 13),
    `${size}${isShare ? ' pts' : '%'}`
  )
}

/** A tile for each figure; `linkOf(name)`: where it leads, or `choose(name)`: what it picks */
export const tiles = ({ headline, before, days }, { linkOf, chosen, choose }) =>
  el(
    'div.tiles',
    {},
    Object.entries(METRICS).map(([name, metric]) => {
      const now = headline[metric.now ?? name]
      const old = before && { ...before, visitors: before.perDay }
      const values = days.map((x) => metric.of(x).reduce((a, b) => a + b, 0))
      const color = metric.series.at(-1).color
      return el(
        linkOf ? 'a.tile' : 'button.tile',
        linkOf
          ? { href: linkOf(name) }
          : {
              type: 'button',
              'aria-pressed': String(name === chosen),
              onclick: () => choose(name),
            },
        el('span.label', {}, icon(metric.icon, 16), metric.label),
        el(
          'span.value',
          {},
          el('b', {}, now === undefined ? '–' : metric.format(now)),
          change(name, now, old)
        ),
        el('small', {}, metric.sub(headline, days) || ' '),
        days.length > 2 &&
          spark(values.slice(-30), name === 'visits' ? KNOWN.color : color)
      )
    })
  )

/** A figure over the days; `count`: how many days the period has */
export function metricCard(numbers, name, count, link) {
  const metric = METRICS[name]
  const { days } = numbers
  const columns = columnsOf(padded(days, count))
  const isWeeks = columns[0].isWeek
  const highest = Math.max(
    0,
    ...columns
      .filter((x) => !x.isBefore)
      .map((x) => metric.of(x).reduce((a, b) => a + b, 0))
  )
  const top = (metric.topOf ?? topOf)(highest)
  const title = `${metric.label} ${metric.now ? '' : `per ${isWeeks ? 'week' : 'day'}`}`
  const drawChart = () =>
    chart({
      ...{ label: title, columns, series: metric.series, of: metric.of },
      ...{ format: metric.format, top },
      more: (x) => name === 'visits' && [[number(x.visits), 'visits in all']],
    })
  const drawTable = () =>
    sortable(
      [
        {
          name: isWeeks ? 'Week' : 'Day',
          isText: true,
          of: (x) => x.day,
          show: (x) => x.name,
        },
        ...Object.entries(METRICS).map(([name, { label, format }]) => ({
          name: label,
          of: (x) => x[name],
          show: (x) => (x[name] === undefined ? '–' : format(x[name])),
        })),
      ],
      columns.filter((x) => !x.isBefore),
      { by: 0 }
    )
  const [side, at] = withTable(title, drawChart, drawTable)
  return card(
    {
      ...{ title, side, link },
      note: days.length < count && `Counting since ${dayName(days[0].day)}`,
    },
    metric.series.length > 1 && el('div.over', {}, legend(metric.series)),
    at
  )
}
