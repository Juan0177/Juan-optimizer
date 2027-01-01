// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The Usage page's numbers: from the visits (the last 90 days) and, before those, the days' totals.
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { callsOf, sittingsOf } from './sittings.mjs'
import { isNew, newcomersFrom, stepsOf, withSameDay } from './sources.mjs'
import { daysUpTo } from './store.mjs'

const DAY = 86_400_000
const MINUTE = 60_000
/** The last hours, by how many: the minutes of a column in their chart */
const STEPS = { 0.5: 5, 1: 5, 3: 15, 12: 60, 24: 60 }
const share = (part, whole) => (whole ? part / whole : 0)
const sum = (values) => values.reduce((a, b) => a + b, 0)

/** The value `q` of the way up the sorted ones: 0.5 the median */
export function quantile(values, q) {
  if (!values.length) return undefined
  const sorted = values.toSorted((a, b) => a - b)
  const at = (sorted.length - 1) * q
  const low = sorted[Math.floor(at)]
  return low + (sorted[Math.ceil(at)] - low) * (at % 1)
}

const FACTS = [
  'lang',
  'shown',
  'country',
  'device',
  'browser',
  'os',
  'source',
  'version',
]
/** The player lost what was on screen, or never got there */
const BROKE = ['crash', 'died', 'start']

/** What a visit adds to its day's totals: the same as the Worker's nightly SQL (src/totals.ts) */
export function addsOf(visit, cases) {
  const { seconds } = visit
  const one = (kind, name, more) => ({
    ...{ kind, name, visits: 1, times: 1, seconds: 0 },
    ...more,
  })
  const timesOf = (kinds) =>
    sum(cases.filter((x) => kinds.includes(x.kind)).map((x) => x.times))
  return [
    one('visit', '', { seconds }),
    visit.had_data !== null &&
      one('data', visit.had_data ? 'some' : 'none', { seconds }),
    ...visit.firsts.map((name) => one('first', name)),
    ...visit.steps.map((name) => one('step', name)),
    ...Object.entries(visit.pages).map(([name, [times, seconds]]) =>
      one('page', name, { times, seconds })
    ),
    ...Object.entries(visit.uses).map(([name, times]) =>
      one('use', name, { times })
    ),
    Object.keys(visit.runs).length && one('ran', ''),
    ...Object.entries(visit.runs).flatMap(([name, run]) => [
      one('run', name, { times: run.started }),
      run.done &&
        one('run done', name, {
          times: run.done,
          seconds: sum(run.seconds ?? []),
        }),
      run.stopped && one('run stopped', name, { times: run.stopped }),
      ...Object.entries(run.failed ?? {}).map(([why, times]) =>
        one('run failed', `${name} ${why}`, { times })
      ),
    ]),
    ...FACTS.map((fact) => one(fact, visit[fact], { seconds })),
    visit.translated && one('translated', visit.lang),
    ...[...new Set(cases.map((x) => x.kind))].map((kind) =>
      one('problem', kind, { times: timesOf([kind]) })
    ),
    timesOf(BROKE) && one('broke', '', { times: timesOf(BROKE) }),
  ].filter(Boolean)
}

const NONE = { visits: 0, times: 0, seconds: 0 }

/** Rows of the days' totals, added up by kind and name */
export class Totals {
  #kinds = new Map()
  constructor(rows) {
    for (const { kind, name, visits, times, seconds } of rows) {
      if (!this.#kinds.has(kind)) this.#kinds.set(kind, new Map())
      const all = this.#kinds.get(kind)
      const at = all.get(name) ?? NONE
      all.set(name, {
        visits: at.visits + visits,
        times: at.times + times,
        seconds: at.seconds + seconds,
      })
    }
  }
  of(kind, name = '') {
    return this.#kinds.get(kind)?.get(name) ?? NONE
  }
  /** A kind's names, those in the most visits first */
  ranked(kind) {
    return [...(this.#kinds.get(kind) ?? [])]
      .map(([name, total]) => ({ name, ...total }))
      .sort((a, b) => b.visits - a.visits || (a.name < b.name ? -1 : 1))
  }
}

const usualSeconds = (visits) =>
  quantile(
    visits.map((visit) => visit.seconds),
    0.5
  )

const VISITORS = {
  all: () => true,
  new: isNew,
  // (of a page that never started nobody knows)
  known: (visit) => visit.had_data !== null && !isNew(visit),
}

const SITES = ['released', 'beta']
/** `all`: both sites, without the builds tested on this machine and the MCP server's sessions */
export const isOf = (site) => (row) =>
  site === 'all' ? SITES.includes(row.site) : row.site === site

/** What visits come to: a period's, and a day's or some minutes' of its chart */
const figuresOf = (totals, visits) => {
  const count = totals.of('visit').visits
  return {
    visits: count,
    newcomers: totals.of('first', 'ever').visits,
    seconds: usualSeconds(visits),
    ran: share(totals.of('ran').visits, count),
    runs: sum(totals.ranked('run').map(({ times }) => times)),
    broke: share(totals.of('broke').visits, count),
  }
}
const headline = (totals, visits, days) => ({
  ...figuresOf(totals, visits),
  perDay: totals.of('first', 'day').visits / days,
  perWeek:
    days < 7 ? undefined : totals.of('first', 'week').visits / (days / 7),
})

const runsOf = (totals, visits, { runs, whys: named } = names) =>
  Object.entries(runs).map(([name, label]) => {
    const run = totals.of('run', name)
    const done = totals.of('run done', name).times
    const stopped = totals.of('run stopped', name).times
    const whys = Object.entries(named)
      .map(([why, label]) => ({
        label,
        times: totals.of('run failed', `${name} ${why}`).times,
      }))
      .filter(({ times }) => times)
      .sort((a, b) => b.times - a.times)
    const failed = sum(whys.map(({ times }) => times))
    const seconds = visits.flatMap((visit) => visit.runs[name]?.seconds ?? [])
    return {
      ...{ name, label, visits: run.visits, started: run.times },
      ...{ done, stopped, failed, whys },
      // the tab was closed or left meanwhile, or died of it
      open: Math.max(0, run.times - done - stopped - failed),
      usual: quantile(seconds, 0.5),
      slow: quantile(seconds, 0.9),
    }
  })

/** What a browser's language is called on the site, if the site has it */
const siteLanguage = (lang, languages) => {
  const code = { 'zh-hans': 'chs', 'zh-hant': 'cht' }[lang] ?? lang
  return languages.includes(code) ? code : undefined
}
const languagesOf = (visits, languages) =>
  new Totals(visits.flatMap((visit) => addsOf(visit, [])))
    .ranked('lang')
    .map(({ name, visits: count }) => {
      const own = siteLanguage(name, languages)
      const its = visits.filter((visit) => visit.lang === name)
      const shown = (is) => its.filter((visit) => is(visit.shown)).length
      return {
        name,
        visits: count,
        isOnSite: !!own,
        inOwn: shown((code) => code === own),
        inEnglish: shown((code) => code === 'en' && code !== own),
        inOther: shown((code) => code !== 'en' && code !== own),
        translated: its.filter((visit) => visit.translated).length,
      }
    })

/** How far newcomers get in their first visit */
const pathOf = (visits) => ({
  ...stepsOf(visits.filter(isNew)),
  back: visits.filter((visit) => visit.steps.includes('return')).length,
})

/**
 * The visits of the last `hours` until all was read: those going on in that time, from when they were
 * first heard from until they last were. A visit counts with all it did since it began: nobody knows
 * when in it that was.
 */
function lastHours({ wanted, addsIn }, hours, readAt) {
  const step = STEPS[hours]
  const minutes = hours * 60
  const end = Math.floor(readAt / MINUTE) + 1
  const start = end - minutes
  const timed = wanted.filter((visit) => visit.seen)
  /** Visits from before the counter kept times have none, or no first one */
  const since = timed.reduce(
    (first, { began, seen }) => Math.min(first, began ?? seen),
    end
  )
  const between = (from, to) => {
    const own = timed.filter(
      ({ began, seen }) => (began ?? since) < to && seen >= from
    )
    return { own, adds: own.flatMap(addsIn) }
  }
  const its = between(start, end)
  const earlier =
    start - minutes >= since ? between(start - minutes, start) : undefined
  return {
    ...its,
    more: {
      step,
      /** (ms; only where it is later than the period's start) */
      since: since > start ? since * MINUTE : undefined,
      days: Array.from({ length: minutes / step }, (_, i) => {
        const from = start + i * step
        const { own, adds } = between(from, from + step)
        return {
          at: from * MINUTE,
          isBefore: from + step <= since,
          ...figuresOf(new Totals(adds), own),
        }
      }),
      headline: {
        ...figuresOf(new Totals(its.adds), its.own),
        began: its.own.filter(({ began }) => began >= start).length,
      },
      before: earlier && figuresOf(new Totals(earlier.adds), earlier.own),
    },
  }
}

/**
 * The visits of the last `days` (0: of all there are), counted on the day they began. Of days older
 * than the visits only the totals are known, `old`.
 */
function lastDays({ wanted, addsIn, ofSite, daily }, { days, site }, now) {
  const isAll = !days
  const [today] = daysUpTo(now, 1)
  const seen = ofSite.reduce((day, x) => (x.day < day ? x.day : day), today)
  const old = isAll
    ? daily.filter((row) => isOf(site)(row) && row.day < seen)
    : []
  const begun = old.reduce((day, x) => (x.day < day ? x.day : day), seen)
  const counted = Math.round((Date.parse(today) - Date.parse(begun)) / DAY) + 1

  /** The totals of the visits from a day until before another */
  const between = (from, to) => {
    const own = wanted.filter((visit) => visit.day >= from && visit.day < to)
    return { own, adds: own.flatMap(addsIn) }
  }
  const listed = daysUpTo(now, isAll ? counted : Math.min(days, counted))
  const { own, adds } = between(listed[0], '~')
  const start = daysUpTo(now, days * 2)[0]
  const earlier =
    !isAll && start >= begun ? between(start, listed[0]) : undefined
  const perDay = Map.groupBy(
    [
      ...old,
      ...own.flatMap((x) => addsIn(x).map((row) => ({ ...row, day: x.day }))),
    ],
    byDay
  )
  const ownPerDay = Map.groupBy(own, byDay)
  return {
    own,
    adds: [...old, ...adds],
    more: {
      days: listed.map((day) => {
        const its = new Totals(perDay.get(day) ?? [])
        return {
          day,
          ...figuresOf(its, ownPerDay.get(day) ?? []),
          visitors: its.of('first', 'day').visits,
        }
      }),
      /** The first day of what only the visits tell: usual times, languages, the newcomers' way */
      seen: isAll ? seen : listed[0],
      headline: headline(new Totals([...old, ...adds]), own, listed.length),
      before:
        earlier &&
        headline(new Totals(earlier.adds), earlier.own, listed.length),
    },
  }
}

/** How many tools a sitting takes: one to try it, or a whole evening */
const CALLS = [
  { name: '1 tool', most: 1 },
  { name: '2 to 5', most: 5 },
  { name: '6 to 20', most: 20 },
  { name: 'More than 20', most: Number.POSITIVE_INFINITY },
]

/** Who uses the MCP server on their computers, and what they do with each tool */
function mcpNumbers({ visits, cases, daily, readAt }, { days, hours }, now) {
  const wanted = sittingsOf(visits.filter(isOf('mcp')))
  const casesOf = Map.groupBy(cases, (row) => row.visit)
  const addsIn = (sitting) =>
    addsOf(
      sitting,
      sitting.ids.flatMap((id) => casesOf.get(id) ?? [])
    )
  const { own, adds, more } =
    hours in STEPS
      ? lastHours({ wanted, addsIn }, hours, readAt)
      : lastDays(
          { wanted, addsIn, ofSite: wanted, daily },
          { days, site: 'mcp' },
          now
        )
  const totals = new Totals(adds)
  const named = (kind) =>
    totals.ranked(kind).map(({ name, visits }) => ({ name, visits }))
  const each = hours ? own : own.filter(({ firsts }) => firsts.includes('day'))
  // (a sandbox is new each time, whoever asked)
  const isTold = ({ device }) => device === 'computer'
  const sizeOf = (sitting) =>
    CALLS.find(({ most }) => callsOf(sitting) <= most).name
  const sizes = Map.groupBy(own, sizeOf)
  return {
    ...more,
    /** Each at most once a day: those new to it, back again, and where neither is known */
    people: {
      fresh: each.filter((x) => isTold(x) && isNew(x)).length,
      back: each.filter((x) => isTold(x) && !isNew(x)).length,
      untold: each.filter((x) => !isTold(x)).length,
    },
    /** Sittings with the player's own characters and gear */
    gear: own.filter(({ runs }) => runs.load_inventory?.done).length,
    sizes: CALLS.map(({ name }) => ({
      name,
      visits: sizes.get(name)?.length ?? 0,
    })),
    hosts: totals.ranked('device').map(({ name, visits }) => ({
      name: names.hosts[name] ?? 'Older version, not told',
      visits,
    })),
    runs: runsOf(totals, own, { runs: names.tools, whys: names.toolWhys }),
    apps: named('browser'),
    systems: named('os'),
    versions: named('version'),
    faults: totals.of('problem', 'logged').times,
  }
}

/**
 * The numbers of the last `days` (0: all there are; then the choices but the site do not count, as
 * for the oldest days only the totals are known) or, with `hours`, of the last of those.
 */
export function usageNumbers(
  read,
  { days, hours, site, device = 'all', lang = 'all', visitors = 'all' },
  languages,
  now = Date.now()
) {
  const { visits, cases, daily, readAt } = read
  const isAll = !hours && !days
  const ofSite = visits.filter(isOf(site))
  const wanted = isAll
    ? ofSite
    : ofSite.filter(
        (visit) =>
          (device === 'all' || visit.device === device) &&
          (lang === 'all' || visit.lang === lang) &&
          VISITORS[visitors](visit)
      )
  const casesOf = Map.groupBy(cases, (row) => row.visit)
  const addsIn = (visit) => addsOf(visit, casesOf.get(visit.id) ?? [])
  const { own, adds, more } =
    hours in STEPS
      ? lastHours({ wanted, addsIn }, hours, readAt)
      : lastDays({ wanted, addsIn, ofSite, daily }, { days, site }, now)
  const totals = new Totals(adds)
  const figuresIn = (its) => figuresOf(new Totals(its.flatMap(addsIn)), its)

  const count = totals.of('visit').visits
  const named = (kind, labels) =>
    Object.entries(labels)
      .map(([name, label]) => ({ name, label, ...totals.of(kind, name) }))
      .map((x) => ({ ...x, share: share(x.visits, count) }))
  const ranked = (fact) =>
    fact === 'source'
      ? withSameDay(totals.ranked(fact), own)
      : totals.ranked(fact)
  const mostFirst = (list) => list.sort((a, b) => b.visits - a.visits)
  return {
    isAll,
    ...more,
    pages: mostFirst(named('page', names.pages)),
    uses: Object.entries(names.uses).map(([group, uses]) => ({
      group,
      uses: mostFirst(named('use', uses)),
    })),
    runs: runsOf(totals, own),
    mcp: mcpNumbers(read, { days, hours }, now),
    languages: languagesOf(own, languages),
    path: pathOf(own),
    newcomersFrom: newcomersFrom(own),
    /** What those did who came over from a guide */
    fromGuides: figuresIn(own.filter(({ uses }) => uses['from-guide'])),
    /** What visits are like on each kind of device */
    devices: Object.entries(names.devices).map(([name, label]) => {
      const its = own.filter((visit) => visit.device === name)
      const adds = new Totals(its.flatMap(addsIn))
      return {
        ...{ name, label, visits: its.length },
        share: share(its.length, own.length),
        seconds: usualSeconds(its),
        ran: share(adds.of('ran').visits, its.length),
        broke: share(adds.of('broke').visits, its.length),
      }
    }),
    problems: named('problem', names.problems),
    facts: Object.fromEntries(
      FACTS.filter((fact) => fact !== 'lang').map((fact) => [
        fact,
        ranked(fact).map((x) => ({ ...x, share: share(x.visits, count) })),
      ])
    ),
    /** The languages there are to choose from */
    langs: [...new Set(ofSite.map((visit) => visit.lang))].sort(),
  }
}

const byDay = (row) => row.day
