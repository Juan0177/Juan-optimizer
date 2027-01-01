import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { guideNumbers, readGuides } from './guides.mjs'

const at = (time) => Date.parse(`${time}:00Z`)
const today = '2027-01-03'
const look = (more = {}) => ({
  ...{ at: at(`${today}T00:00`), site: 'released', page: 'hu-tao' },
  ...{ shown: 'en', lang: 'en', source: '', country: 'IN' },
  ...{ device: 'phone', who: 'new', entry: 'yes', views: 1 },
  ...{ visitors: 0, stayed: 0, seconds: 0, toApp: 0, calculated: 0 },
  ...more,
})
const next = (more) => look({ entry: '', ...more })
const columns = [{ day: '2027-01-02' }, { day: today }]
const ALL = { days: 2, site: 'all' }
const numbersOf = (days, choices = ALL) =>
  guideNumbers({ days, minutes: [] }, choices, columns)

describe('what looks at guides come to', () => {
  it('is visits with the pages in them, the time and how they end', () => {
    const { headline, days, before } = numbersOf([
      look({ views: 3, visitors: 2, stayed: 2, seconds: 60 }),
      look({ who: 'back', visitors: 1, source: 'google.de' }),
      next({ page: 'teams', views: 4, stayed: 4, seconds: 140, toApp: 1 }),
      look({ at: at('2027-01-01T00:00'), views: 9, visitors: 9 }),
      look({ site: 'local', views: 50 }),
    ])
    expect(headline).toEqual({
      ...{ visits: 4, newcomers: 2, visitors: 3, perDay: 1.5 },
      ...{ pages: 2, seconds: 50, left: 0.5, toApp: 0.25 },
    })
    expect(days.map(({ day, visits }) => [day, visits])).toEqual([
      ['2027-01-02', 0],
      [today, 4],
    ])
    expect(before).toBeUndefined()
  })

  it('is set beside the same time before, once that was counted whole', () => {
    const { before } = numbersOf([
      look(),
      look({ at: at('2027-01-01T00:00'), views: 3 }),
      look({ at: at('2026-12-31T00:00'), views: 2 }),
    ])
    expect(before.visits).toBe(5)
  })

  it('leaves out the days before they were counted', () => {
    const { days, headline } = numbersOf([look({ visitors: 4 })])
    expect(days.map(({ day }) => day)).toEqual([today])
    expect(headline.perDay).toBe(4)
    const none = numbersOf([])
    expect(none.headline).toMatchObject({ visits: 0, perDay: 0 })
    expect(none.days).toEqual([])
  })

  it('goes by the choices', () => {
    const rows = [
      look({ site: 'beta' }),
      look({ device: 'desktop', lang: 'fr', who: 'player' }),
    ]
    const visits = (choices) =>
      numbersOf(rows, { ...ALL, ...choices }).headline.visits
    expect(visits({})).toBe(2)
    for (const choice of [
      { site: 'beta' },
      { device: 'phone' },
      { lang: 'fr' },
      { visitors: 'new' },
      { visitors: 'known' },
    ])
      expect([choice, visits(choice)]).toEqual([choice, 1])
  })

  it('counts the last hours by their minutes', () => {
    const minutes = [
      look({ at: at(`${today}T09:55`) }),
      look({ at: at(`${today}T10:05`), views: 2 }),
      look({ at: at(`${today}T10:20`), views: 4 }),
    ]
    const { step, days, headline, before } = guideNumbers(
      { days: [look({ at: at('2027-01-01T00:00') })], minutes },
      { hours: 0.5, site: 'all' },
      [{ at: at(`${today}T10:00`) }, { at: at(`${today}T10:15`) }]
    )
    expect(step).toBe(15)
    expect(days.map(({ visits }) => visits)).toEqual([2, 4])
    expect([headline.visits, before.visits]).toEqual([6, 1])
  })
})

it('tells of each page who came in there, and how', () => {
  const { pages, missing } = numbersOf([
    look({ source: 'google.co.in', views: 2, stayed: 1, seconds: 30 }),
    look({ source: 'gemini.google.com' }),
    next({ views: 1, stayed: 1, seconds: 10, toApp: 1 }),
    next({ page: 'teams', views: 9 }),
    look({ page: 'missing/hutao', views: 3 }),
    look({ page: 'missing' }),
  ])
  expect(pages.map(({ name }) => name)).toEqual(['teams', 'hu-tao'])
  expect(pages[1]).toEqual({
    ...{ name: 'hu-tao', views: 4, entries: 3, searched: 2 },
    ...{ left: 0.5, seconds: 10, toApp: 0.25 },
  })
  expect(missing).toEqual([
    { name: 'hutao', visits: 3 },
    { name: '', visits: 1 },
  ])
})

it('ranks where visits come from, a site’s addresses as one', () => {
  const { sources, countries } = numbersOf([
    look({ source: 'google.com', views: 2, stayed: 2 }),
    look({ source: 'google.de', country: 'DE' }),
    next({ source: 'google.de', country: 'DE', views: 3 }),
    look({ source: 'app' }),
    next({ source: '', views: 7 }),
  ])
  expect(sources).toMatchObject([
    { name: 'Google', visits: 3, pages: 2, left: 1 / 3 },
    { name: 'app', visits: 1 },
  ])
  expect(countries.map(({ name, visits }) => [name, visits])).toEqual([
    ['IN', 3],
    ['DE', 1],
  ])
})

describe('reading them', () => {
  let cache
  beforeEach(() => {
    cache = mkdtempSync(join(tmpdir(), 'guides-'))
  })
  afterEach(() => rmSync(cache, { recursive: true }))

  /** Analytics Engine with a row on each of these days */
  const store = (days) => {
    const asked = []
    const ask = async (sql) => {
      const [, since] = sql.match(/toDateTime\((\d+)\)/)
      const [, limit, offset] = sql.match(/LIMIT (\d+) OFFSET (\d+)/)
      const isDays = sql.includes("'1' DAY")
      if (isDays) asked.push(new Date(since * 1000).toISOString().slice(0, 10))
      const rows = days
        .map((day) => look({ at: Date.parse(day) / 1000 }))
        .filter((row) => row.at >= since)
      return rows.slice(+offset, +offset + +limit)
    }
    return { ask, asked }
  }
  const DAYS = ['2027-01-01', '2027-01-02', '2027-01-03']

  it('keeps the days that are over, and asks for them no more', async () => {
    const { ask, asked } = store(DAYS)
    const now = at(`${today}T10:00`)
    const first = await readGuides({ ask, cache, now })
    expect(first.days.map((row) => row.at)).toEqual(DAYS.map(Date.parse))
    expect(readdirSync(cache)).toEqual(['2027-01-01.json', '2027-01-02.json'])
    expect(await readGuides({ ask, cache, now })).toEqual(first)
    expect(asked).toEqual(['2026-10-05', '2027-01-03'])
  })

  it('waits an hour with the day before', async () => {
    const { ask } = store(DAYS)
    await readGuides({ ask, cache, now: at(`${today}T00:59`) })
    expect(readdirSync(cache)).toEqual(['2027-01-01.json'])
  })
})
