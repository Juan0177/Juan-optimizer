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
import {
  card,
  clockOf,
  dayName,
  duration,
  el,
  few,
  icon,
  number,
  percent,
} from './parts.js'

const one = (name, color = KNOWN.color) => [{ name, color }]
const topShare = (highest) => Math.min(1, topOf(highest * 100, 1) / 100)
/** `of`: a day's value, or its parts; `now`: the period's, where it goes by another name */
const VISITS = {
  visits: {
    ...{ label: 'Visits', icon: 'usage', format: number },
    series: [KNOWN, NEW],
    of: (x) => [x.visits - x.newcomers, x.newcomers],
    sub: ({ visits, newcomers, began }, days, step) =>
      (began !== undefined && `${number(began)} began in this time`) ||
      (step && `${number(newcomers)} new`) ||
      (days.length > 1
        ? `${number(visits / days.length)} a day`
        : 'today so far'),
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
/** …and of the visits to the guides */
export const GUIDE_METRICS = {
  ...{ visits: VISITS.visits, visitors: VISITS.visitors },
  pages: {
    ...{ label: 'Pages a visit', icon: 'guide', format: few },
    series: one('Pages a visit'),
    of: (x) => [x.pages],
    sub: ({ pages, visits }) => `${number(pages * visits)} in all`,
  },
  seconds: {
    ...VISITS.seconds,
    ...{ label: 'Time a visit', series: one('Time a visit') },
    sub: () => 'in use, on average',
  },
  left: {
    ...{ label: 'Left at once', icon: 'leave', format: percent },
    ...{ isShare: true, topOf: topShare, isBad: true },
    series: one('Left at once', 'var(--bad)'),
    of: (x) => [x.left],
    sub: () => 'within 10 seconds',
  },
  toApp: {
    ...{ label: 'On to the app', icon: 'external', format: percent },
    ...{ isShare: true, topOf: topShare },
    series: one('On to the app'),
    of: (x) => [x.toApp],
    sub: () => 'of the visits',
  },
}
/** (who of some hours' visitors came earlier that day is not known) */
const metricsOf = ({ step }, metrics) =>
  Object.entries(metrics).filter(([name]) => !step || name !== 'visitors')
/** (a tab's address may have a figure of another one's) */
const chosenOf = (metrics, name) => (name in metrics ? name : 'visits')

/** How a figure changed on the days before */
function change({ isShare, isBad }, now, old, step) {
  if (!old || now === undefined) return undefined
  const by = isShare ? (now - old) * 100 : (now / old - 1) * 100
  const size = isShare ? Math.abs(by).toFixed(1) : number(Math.abs(by))
  if (Number(size) === 0) return el('span.delta', {}, 'as before')
  const isUp = by > 0
  return el(
    'span.delta',
    {
      class: isUp === !isBad ? 'good' : 'bad',
      title: step
        ? 'Compared with the same length of time before'
        : 'Compared with as many days before',
    },
    icon(isUp ? 'up' : 'down', 13),
    `${size}${isShare ? ' pts' : '%'}`
  )
}

/** A tile for each figure; `linkOf(name)`: where it leads, or `choose(name)`: what it picks */
export const tiles = (
  numbers,
  { linkOf, chosen, choose, metrics = VISITS }
) => {
  const { headline, before, days, step } = numbers
  return el(
    'div.tiles',
    {},
    metricsOf(numbers, metrics).map(([name, metric]) => {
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
              'aria-pressed': String(name === chosenOf(metrics, chosen)),
              onclick: () => choose(name),
            },
        el('span.label', {}, icon(metric.icon, 16), metric.label),
        el(
          'span.value',
          {},
          el('b', {}, now === undefined ? '–' : metric.format(now)),
          change(metric, now, old?.[name], step)
        ),
        el('small', {}, metric.sub(headline, days, step) || ' '),
        days.length > 2 &&
          spark(values.slice(-30), name === 'visits' ? KNOWN.color : color)
      )
    })
  )
}

/** The last hours, some minutes to a column */
const stepsOf = ({ days, step }) =>
  days.map((x) => ({
    ...x,
    name: `${clockOf(x.at)} to ${clockOf(x.at + step * 60_000)}`,
    mark: clockOf(x.at),
  }))

/** A figure over the days; `count`: how many days the period has */
export function metricCard(
  numbers,
  chosen,
  count,
  { metrics = VISITS, label, link } = {}
) {
  const known = metricsOf(numbers, metrics)
  const name = chosenOf(Object.fromEntries(known), chosen)
  const metric = metrics[name]
  const { days, step } = numbers
  const columns = step ? stepsOf(numbers) : columnsOf(padded(days, count))
  const isWeeks = columns[0].isWeek
  const every = step === 60 ? 'every hour' : `every ${step} minutes`
  const highest = Math.max(
    0,
    ...columns
      .filter((x) => !x.isBefore)
      .map((x) => metric.of(x).reduce((a, b) => a + b, 0))
  )
  const top = (metric.topOf ?? topOf)(highest)
  const by = metric.now ? '' : ` by ${isWeeks ? 'week' : 'day'}`
  const title = `${label ?? metric.label}${step ? `, ${every}` : by}`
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
          name: (step && 'Time') || (isWeeks ? 'Week' : 'Day'),
          isText: true,
          of: (x) => x.at ?? x.day,
          show: (x) => x.name,
        },
        ...known.map(([name, { label, format }]) => ({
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
      note:
        !step &&
        days.length < count &&
        `Counting since ${dayName(days[0].day)}`,
    },
    metric.series.length > 1 && el('div.over', {}, legend(metric.series)),
    at
  )
}
