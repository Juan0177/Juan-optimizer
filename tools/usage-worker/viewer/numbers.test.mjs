// biome-ignore-all lint/style/noRestrictedImports: parts of the same tool
import { describe, expect, it } from 'vitest'
import { storeVisit } from '../src/store'
import { openTestDb } from '../src/testDb'
import { countDays } from '../src/totals'
import { addsOf, quantile, Totals, usageNumbers } from './numbers.mjs'
import { siteLanguages } from './reports.mjs'
import { dayOf, readUsage } from './store.mjs'
import { problem, visit, where } from './testVisits.mjs'

const NOW = Date.parse('2026-12-28T10:00:00Z')
const LANGUAGES = siteLanguages()
const ALL = { days: 30, site: 'all' }
const newcomer = { hadData: false, firsts: ['day', 'week', 'month', 'ever'] }

/** The numbers of visits given as [the visit, where, its errors], counted each night until now */
async function numbersOf(visits, choices = ALL) {
  const { db, rows, close } = openTestDb()
  const first = Math.max(0, ...visits.map(([, { back = 0 } = {}]) => back))
  for (let night = first; night >= 0; night--) {
    for (const [i, [more, at = {}, problems = []]] of visits.entries()) {
      const { back = 0, ...place } = at
      if (back !== night) continue
      const row = where({ day: dayOf(NOW, back), ...place })
      await storeVisit(db, visit({ id: `v${i}`, ...more }), problems, row)
    }
    await countDays(db, NOW - night * 86_400_000)
  }
  const usage = await readUsage({
    query: async (sql) => sql.split('; ').map(rows),
    now: NOW,
  })
  close()
  return { usage, ...usageNumbers(usage, choices, LANGUAGES, NOW) }
}
const named = (list, name) => list.find((x) => x.name === name)

it('adds a visit up as the Worker does at night', async () => {
  const { usage } = await numbersOf([
    [
      {
        ...newcomer,
        steps: ['data', 'run', 'return'],
        isTranslated: true,
        lang: 'fr',
        pages: { home: [2, 30], 'team-kqm': [1, 5] },
        runs: {
          kqm: {
            started: 5,
            done: 2,
            stopped: 1,
            failed: { memory: 1, other: 2 },
            seconds: [1.5, 20],
          },
          optimize: { started: 1 },
        },
      },
      {},
      [
        problem({ id: 'a', kind: 'crash', times: 2 }),
        problem({ id: 'b', kind: 'logged', times: 4 }),
        problem({ id: 'c', kind: 'logged' }),
      ],
    ],
    [
      { source: 'discord.com', runs: {} },
      { country: '', back: 1 },
    ],
    [
      { hadData: undefined, firsts: [], pages: {}, uses: {}, runs: {} },
      { device: '', site: 'beta' },
      [problem({ id: 'd', kind: 'start' })],
    ],
  ])
  const adds = usage.visits.flatMap((x) =>
    addsOf(
      x,
      usage.cases.filter((row) => row.visit === x.id)
    )
  )
  for (const kind of new Set(usage.daily.map((row) => row.kind)))
    expect([kind, new Totals(adds).ranked(kind)]).toEqual([
      kind,
      new Totals(usage.daily)
        .ranked(kind)
        .map((x) => ({ ...x, seconds: expect.closeTo(x.seconds, -0.5) })),
    ])
  expect(new Set(adds.map((x) => x.kind))).toEqual(
    new Set(usage.daily.map((x) => x.kind))
  )
})

describe('the visits chosen', () => {
  const visits = [
    [
      { ...newcomer, lang: 'ko' },
      { back: 2, device: 'phone' },
    ],
    [{ lang: 'ko' }, { back: 1, site: 'beta' }],
    [{ lang: 'de' }, { back: 8 }],
    [{ hadData: undefined, firsts: [] }, { device: '' }],
    [{}, { site: 'local' }],
  ]
  it.each([
    [{}, 4],
    [{ days: 7 }, 3],
    [{ site: 'beta' }, 1],
    [{ site: 'local' }, 1],
    [{ device: 'phone' }, 1],
    [{ lang: 'ko' }, 2],
    [{ visitors: 'new' }, 1],
    [{ visitors: 'known' }, 2],
    [{ visitors: 'known', lang: 'ko', site: 'released' }, 0],
  ])('%o', async (choices, count) => {
    const { headline, days, langs } = await numbersOf(visits, {
      ...ALL,
      ...choices,
    })
    expect(headline.visits).toBe(count)
    expect(days.reduce((sum, x) => sum + x.visits, 0)).toBe(count)
    if (!choices.site) expect(langs).toEqual(['de', 'en', 'ko'])
  })

  it('goes by the days since the counts began, and lists each', async () => {
    const { days, headline } = await numbersOf(visits)
    expect(days).toHaveLength(9)
    expect(days[0]).toMatchObject({
      ...{ day: dayOf(NOW, 8), visits: 1, newcomers: 0 },
    })
    expect(days[1].visits).toBe(0)
    expect(days[6]).toMatchObject({
      ...{ day: dayOf(NOW, 2), visits: 1, newcomers: 1 },
    })
    expect(headline.perDay).toBeCloseTo(3 / 9)
  })
})

it('compares with the period before, once it was counted in full', async () => {
  const visits = [
    [{ seconds: 100 }, { back: 13 }],
    [{ seconds: 20 }, { back: 8 }],
    [{ seconds: 30, runs: {} }, { back: 2 }],
  ]
  const { headline, before } = await numbersOf(visits, { ...ALL, days: 7 })
  expect(headline).toMatchObject({ visits: 1, seconds: 30, ran: 0 })
  expect(before).toMatchObject({ visits: 2, seconds: 60, ran: 1 })
  expect((await numbersOf(visits)).before).toBeUndefined()
})

it('knows of older days what their totals tell', async () => {
  const run = { kqm: { started: 2, failed: { other: 1 }, seconds: [] } }
  const visits = [
    [{ ...newcomer, seconds: 10, runs: run }, { back: 200 }],
    [{ seconds: 90 }, { back: 100, country: 'FR' }],
    [{ seconds: 50 }, { back: 5 }],
    [{}, { back: 300, site: 'local' }],
  ]
  const all = await numbersOf(visits, { days: 0, site: 'all' })
  expect(all.usage.visits).toHaveLength(1)
  expect(all.days).toHaveLength(201)
  expect(all.days[0]).toMatchObject({ visits: 1, newcomers: 1 })
  expect(all.seen).toBe(dayOf(NOW, 5))
  expect(all.headline).toMatchObject({ visits: 3, newcomers: 1, seconds: 50 })
  expect(named(all.pages, 'home')).toMatchObject({ visits: 3, share: 1 })
  expect(named(all.runs, 'kqm')).toMatchObject({
    ...{ started: 4, done: 2, failed: 1, open: 1, usual: 12.5 },
    whys: [{ label: 'Broke', times: 1 }],
  })
  expect(all.facts.country.map((x) => [x.name, x.visits])).toEqual([
    ['IN', 2],
    ['FR', 1],
  ])
})

it('tells which languages are read, and in which the site shows', async () => {
  const { languages } = await numbersOf([
    [{ lang: 'zh-hans', shown: 'chs' }],
    [{ lang: 'zh-hans', shown: 'en' }],
    [{ lang: 'zh-hans', shown: 'ja', isTranslated: true }],
    [{ lang: 'pl', shown: 'en', isTranslated: true }],
  ])
  expect(languages).toEqual([
    {
      ...{ name: 'zh-hans', visits: 3, isOnSite: true },
      ...{ inOwn: 1, inEnglish: 1, inOther: 1, translated: 1 },
    },
    {
      ...{ name: 'pl', visits: 1, isOnSite: false },
      ...{ inOwn: 0, inEnglish: 1, inOther: 0, translated: 1 },
    },
  ])
})

it('tells how far newcomers get', async () => {
  const { path } = await numbersOf([
    [{ ...newcomer, steps: ['data', 'team', 'run'] }],
    [{ ...newcomer, steps: ['data'] }],
    [{ ...newcomer, seconds: 4 }],
    [{ steps: ['run', 'return'] }],
  ])
  expect(path).toEqual({
    ...{ visits: 3, left: 1, data: 2, team: 1, run: 1, back: 1 },
  })
})

it('has each day by itself, and each kind of device', async () => {
  const { days, devices } = await numbersOf([
    [{ seconds: 10 }, { back: 1 }, [problem({ kind: 'crash' })]],
    [
      { seconds: 30, runs: {}, firsts: [] },
      { back: 1, device: 'phone' },
    ],
    [{ seconds: 50 }, {}, [problem({ kind: 'logged' })]],
  ])
  expect(days.at(-2)).toMatchObject({
    ...{ visits: 2, visitors: 1, seconds: 20, ran: 0.5, broke: 0.5 },
  })
  expect(days.at(-1)).toMatchObject({ visits: 1, ran: 1, broke: 0 })
  expect(named(devices, 'phone')).toMatchObject({
    ...{ label: 'Phone', visits: 1, seconds: 30, ran: 0, broke: 0 },
  })
  expect(named(devices, 'desktop')).toMatchObject({
    ...{ visits: 2, seconds: 30, ran: 1, broke: 0.5 },
  })
  expect(named(devices, 'tablet')).toMatchObject({ visits: 0, share: 0 })
})

it('lists every name, used or not', async () => {
  const { pages, uses, runs } = await numbersOf([])
  expect(pages.length).toBeGreaterThan(15)
  expect(uses.flatMap((group) => group.uses).length).toBeGreaterThan(40)
  expect(runs.every(({ started }) => started === 0)).toBe(true)
})

it('finds the languages of the site', () => {
  expect(LANGUAGES).toContain('chs')
  expect(LANGUAGES.length).toBeGreaterThan(12)
})

it.each([
  [[], undefined],
  [[5], 5],
  [[1, 9], 5],
  [[30, 10, 20], 20],
])('the middle of %o is %s', (values, middle) => {
  expect(quantile(values, 0.5)).toBe(middle)
})
