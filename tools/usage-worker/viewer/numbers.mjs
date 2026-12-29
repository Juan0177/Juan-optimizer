// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// The Usage page's numbers: from the visits (the last 90 days) and, before those, the days' totals.
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { daysUpTo } from './store.mjs'

const DAY = 86_400_000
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

const isNew = (visit) => visit.firsts.includes('ever')
const VISITORS = {
  all: () => true,
  new: isNew,
  // (of a page that never started nobody knows)
  known: (visit) => visit.had_data !== null && !isNew(visit),
}

/** `all`: both sites, without the builds tested on this machine */
export const isOf = (site) => (row) =>
  site === 'all' ? row.site !== 'local' : row.site === site

const headline = (totals, visits, days) => {
  const count = totals.of('visit').visits
  return {
    visits: count,
    newcomers: totals.of('first', 'ever').visits,
    perDay: totals.of('first', 'day').visits / days,
    perWeek:
      days < 7 ? undefined : totals.of('first', 'week').visits / (days / 7),
    seconds: usualSeconds(visits),
    ran: share(totals.of('ran').visits, count),
    broke: share(totals.of('broke').visits, count),
  }
}

const runsOf = (totals, visits) =>
  Object.entries(names.runs).map(([name, label]) => {
    const run = totals.of('run', name)
    const done = totals.of('run done', name).times
    const stopped = totals.of('run stopped', name).times
    const whys = Object.entries(names.whys)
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
function pathOf(visits) {
  const first = visits.filter(isNew)
  const took = (step) =>
    first.filter((visit) => visit.steps.includes(step)).length
  return {
    visits: first.length,
    left: first.filter((visit) => visit.seconds < 10).length,
    data: took('data'),
    team: took('team'),
    run: took('run'),
    back: visits.filter((visit) => visit.steps.includes('return')).length,
  }
}

/**
 * `days`: 0 for all days there are; of those older than the visits only the totals are known, so
 * then the other choices do not count.
 */
export function usageNumbers(
  { visits, cases, daily },
  { days, site, device = 'all', lang = 'all', visitors = 'all' },
  languages,
  now = Date.now()
) {
  const isAll = !days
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
    const adds = own.flatMap((x) => addsOf(x, casesOf.get(x.id) ?? []))
    return { own, adds }
  }
  const listed = daysUpTo(now, isAll ? counted : Math.min(days, counted))
  const { own, adds } = between(listed[0], '~')
  const totals = new Totals([...old, ...adds])
  const start = daysUpTo(now, days * 2)[0]
  const earlier =
    !isAll && start >= begun ? between(start, listed[0]) : undefined

  const count = totals.of('visit').visits
  const named = (kind, labels) =>
    Object.entries(labels)
      .map(([name, label]) => ({ name, label, ...totals.of(kind, name) }))
      .map((x) => ({ ...x, share: share(x.visits, count) }))
  const mostFirst = (list) => list.sort((a, b) => b.visits - a.visits)
  const addsIn = (visit) => addsOf(visit, casesOf.get(visit.id) ?? [])
  const perDay = Map.groupBy(
    [
      ...old,
      ...own.flatMap((x) => addsIn(x).map((row) => ({ ...row, day: x.day }))),
    ],
    byDay
  )
  const ownPerDay = Map.groupBy(own, byDay)
  return {
    isAll,
    days: listed.map((day) => {
      const its = new Totals(perDay.get(day) ?? [])
      const { visits } = its.of('visit')
      return {
        ...{ day, visits },
        newcomers: its.of('first', 'ever').visits,
        visitors: its.of('first', 'day').visits,
        seconds: usualSeconds(ownPerDay.get(day) ?? []),
        ran: share(its.of('ran').visits, visits),
        broke: share(its.of('broke').visits, visits),
      }
    }),
    /** The first day of what only the visits tell: usual times, languages, the newcomers' way */
    seen: isAll ? seen : listed[0],
    headline: headline(totals, own, listed.length),
    before:
      earlier && headline(new Totals(earlier.adds), earlier.own, listed.length),
    pages: mostFirst(named('page', names.pages)),
    uses: Object.entries(names.uses).map(([group, uses]) => ({
      group,
      uses: mostFirst(named('use', uses)),
    })),
    runs: runsOf(totals, own),
    languages: languagesOf(own, languages),
    path: pathOf(own),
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
        totals
          .ranked(fact)
          .map((x) => ({ ...x, share: share(x.visits, count) })),
      ])
    ),
    /** The languages there are to choose from */
    langs: [...new Set(ofSite.map((visit) => visit.lang))].sort(),
  }
}

const byDay = (row) => row.day
