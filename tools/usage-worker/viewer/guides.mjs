// biome-ignore-all lint/style/noRestrictedImports: Node runs this and knows no aliases
// How the guides, the site's static pages (apps/frontend/seo), are used. The usage Worker writes each
// look at one to Workers Analytics Engine (src/guides.ts), which keeps it for three months.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import names from '../../../libs/gi/usage/src/names.json' with { type: 'json' }
import { GUIDE_NUMBERS, GUIDE_TEXTS } from '../../../libs/gi/usage/src/post.ts'
import { analyticsQuery, startOf } from './analytics.mjs'
import { isOf } from './numbers.mjs'
import { familyOf, isSearch } from './sources.mjs'
import { dayOf } from './store.mjs'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const KEPT_DAYS = 90
/** Rows in one answer */
const PAGE = 10_000
/** In place of a page, with the address that was asked for: there is none */
const MISSING = /^missing(?:\/|$)/

const texts = GUIDE_TEXTS.map((name, i) => [name, `blob${i + 1}`]).filter(
  ([name]) => !['browser', 'os'].includes(name)
)
const KEYS = ['at', ...texts.map(([name]) => name)].join(', ')
const VALUES = [
  ...texts.map(([name, column]) => `${column} AS ${name}`),
  ...GUIDE_NUMBERS.map(
    (name, i) => `SUM(_sample_interval * double${i + 1}) AS ${name}`
  ),
].join(', ')

/** The looks from a time on, those alike in the same day or minutes as one row */
async function readRows(ask, every, since) {
  const rows = []
  for (;;) {
    const found = await ask(
      `SELECT ${startOf(every)} AS at, ${VALUES} FROM stellar_guides WHERE timestamp >= toDateTime(${Math.floor(since / 1000)}) GROUP BY ${KEYS} ORDER BY ${KEYS} LIMIT ${PAGE} OFFSET ${rows.length} FORMAT JSON`
    )
    rows.push(...found.map((row) => ({ ...row, at: Number(row.at) * 1000 })))
    if (found.length < PAGE) return rows
  }
}

/**
 * All looks there are, by the day, and those of the last two days by five minutes. A day that is over
 * does not change: it is read once and then kept in the folder `cache`, for good.
 */
export async function readGuides({
  ask = analyticsQuery(),
  cache,
  now = Date.now(),
}) {
  mkdirSync(cache, { recursive: true })
  const kept = readdirSync(cache)
    .filter((name) => /^\d{4}-\d\d-\d\d\.json$/.test(name))
    .sort()
  const last = kept.at(-1)?.slice(0, 10)
  const since = last ? Date.parse(last) + DAY : now - KEPT_DAYS * DAY
  const [fresh, minutes] = await Promise.all([
    readRows(ask, "'1' DAY", since),
    readRows(ask, "'5' MINUTE", now - 2 * DAY),
  ])
  // (an hour of slack: a look that began before midnight may be told of after it)
  const today = dayOf(now - HOUR)
  for (const [at, rows] of Map.groupBy(fresh, (row) => row.at))
    if (dayOf(at) < today)
      writeFileSync(join(cache, `${dayOf(at)}.json`), JSON.stringify(rows))
  return {
    days: [
      ...kept.flatMap((name) =>
        JSON.parse(readFileSync(join(cache, name), 'utf8'))
      ),
      ...fresh,
    ],
    minutes,
  }
}

const sum = (rows, name) => rows.reduce((all, row) => all + row[name], 0)
const share = (part, whole) => (whole ? part / whole : 0)
const entriesOf = (rows) => rows.filter(({ entry }) => entry)
const leftOf = (rows) => {
  const views = sum(rows, 'views')
  return share(Math.max(0, views - sum(rows, 'stayed')), views)
}

/** What the visits come to that some looks were in */
function visitsOf(rows) {
  const entries = entriesOf(rows)
  const visits = sum(entries, 'views')
  return {
    visits,
    newcomers: sum(
      entries.filter(({ who }) => who === 'new'),
      'visitors'
    ),
    visitors: sum(entries, 'visitors'),
    pages: share(sum(rows, 'views'), visits),
    seconds: share(sum(rows, 'seconds'), visits),
    left: leftOf(entries),
    toApp: Math.min(1, share(sum(rows, 'toApp'), visits)),
  }
}

const byName = (a, b) => (a.name < b.name ? -1 : 1)
/** The names `nameOf` gives, those of the most visits first */
const ranked = (rows, nameOf, labels = {}) =>
  [...Map.groupBy(rows, nameOf)]
    .map(([name, its]) => ({ name: labels[name] ?? name, ...visitsOf(its) }))
    .filter(({ visits }) => visits)
    .sort((a, b) => b.visits - a.visits || byName(a, b))

/** The pages themselves, those looked at most first */
const pagesOf = (rows) =>
  [...Map.groupBy(rows, ({ page }) => page)]
    .map(([name, its]) => {
      const views = sum(its, 'views')
      const entries = entriesOf(its)
      const searched = entries.filter(({ source }) => isSearch(source))
      return {
        ...{ name, views, left: leftOf(its) },
        entries: sum(entries, 'views'),
        searched: sum(searched, 'views'),
        seconds: share(sum(its, 'seconds'), views),
        toApp: share(sum(its, 'toApp'), views),
      }
    })
    .sort((a, b) => b.views - a.views || byName(a, b))

const VISITORS = {
  all: () => true,
  new: ({ who }) => who === 'new',
  known: ({ who }) => who !== 'new',
}

/** The looks in the time of the chart's `columns`, which are those of the visits to the app */
export function guideNumbers(
  { days, minutes },
  { hours, site, device = 'all', lang = 'all', visitors = 'all' },
  columns
) {
  const wanted = (hours ? minutes : days).filter(
    (row) =>
      isOf(site)(row) &&
      (device === 'all' || row.device === device) &&
      (lang === 'all' || row.lang === lang) &&
      VISITORS[visitors](row)
  )
  const between = (from, to) => wanted.filter(({ at }) => at >= from && at < to)
  const startsAt = ({ at, day }) => at ?? Date.parse(day)
  const step = hours ? columns[1].at - columns[0].at : DAY
  const start = startsAt(columns[0])
  const length = columns.length * step
  /** The day they were first counted on */
  const since = days.reduce(
    (first, { at }) => Math.min(first, at),
    Number.POSITIVE_INFINITY
  )
  const figures = columns.map(({ at, day }) => {
    const from = startsAt({ at, day })
    return {
      ...(hours ? { at } : { day }),
      isBefore: from + step <= since,
      ...visitsOf(between(from, from + step)),
    }
  })
  const counted = figures.filter(({ isBefore }) => !isBefore)
  const headline = (rows) => {
    const its = visitsOf(rows)
    return { ...its, perDay: share(its.visitors, counted.length) }
  }
  const rows = between(start, start + length)
  const [looks, missed] = [false, true].map((isMissing) =>
    rows.filter(({ page }) => MISSING.test(page) === isMissing)
  )
  return {
    step: hours ? step / MINUTE : undefined,
    days: hours ? figures : counted,
    headline: headline(rows),
    before:
      start - length >= since
        ? headline(between(start - length, start))
        : undefined,
    pages: pagesOf(looks),
    /** The addresses that were asked for in vain; '': it was none like ours */
    missing: pagesOf(missed).map(({ name, views }) => ({
      name: name.replace(MISSING, ''),
      visits: views,
    })),
    calculated: sum(rows, 'calculated'),
    sources: ranked(rows, ({ source }) => familyOf(source)),
    countries: ranked(rows, ({ country }) => country),
    languages: ranked(rows, ({ lang }) => lang),
    devices: ranked(rows, (row) => row.device, names.devices),
    people: ranked(rows, ({ who }) => who, names.guests),
  }
}
