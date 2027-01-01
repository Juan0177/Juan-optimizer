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
      const minute = NOW / 60_000 - back * 1440
      const row = where({ day: dayOf(NOW, back), minute, ...place })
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

describe('the last hours', () => {
  const END = NOW / 60_000
  /** Visits given as how many minutes ago each began and was last heard from, and what more it is */
  async function hoursOf(times, choices) {
    const { usage } = await numbersOf(
      times.map(([, , more = {}, problems]) => [more, {}, problems])
    )
    for (const visit of usage.visits) {
      const [began, seen] = times[Number(visit.id.slice(1))]
      visit.began = began === null ? null : END - began
      visit.seen = seen === null ? null : END - seen
    }
    return usageNumbers(usage, { ...ALL, days: 7, ...choices }, LANGUAGES, NOW)
  }

  it('have the visits going on in them, whenever they began', async () => {
    const times = [
      [3, 0, { uses: { 'er-calculator': 1 } }],
      [200, 10],
      [29, 29],
      [90, 31],
      [30, 30],
    ]
    const half = await hoursOf(times, { hours: 0.5 })
    expect(half.headline).toMatchObject({ visits: 3, began: 2 })
    expect(half.days).toHaveLength(6)
    expect(half.days.map((x) => x.visits)).toEqual([2, 1, 1, 1, 0, 1])
    expect(half.days[0].at).toBe(NOW - 29 * 60_000)
    expect(half.before).toMatchObject({ visits: 3 })
    const uses = half.uses.flatMap((group) => group.uses)
    expect(named(uses, 'er-calculator')).toMatchObject({ visits: 3 })
    const day = await hoursOf(times, { hours: 24 })
    expect(day.headline.visits).toBe(5)
    expect(day.days).toHaveLength(24)
  })

  it('go by the visitors chosen, and by what broke', async () => {
    const times = [
      [5, 1, { ...newcomer, lang: 'ko' }, [problem({ kind: 'crash' })]],
      [5, 1, { lang: 'ko' }],
      [5, 1],
    ]
    const all = await hoursOf(times, { hours: 1, lang: 'ko' })
    expect(all.headline).toMatchObject({ visits: 2, newcomers: 1, broke: 0.5 })
    const known = await hoursOf(times, { hours: 1, visitors: 'known' })
    expect(known.headline.visits).toBe(2)
  })

  it('leave out what came before the counter kept times, and say so', async () => {
    const times = [
      [null, null],
      [null, 95],
      [60, 20],
    ]
    const some = await hoursOf(times, { hours: 3 })
    expect(some.headline).toMatchObject({ visits: 2, began: 1 })
    expect(some.since).toBe(NOW - 95 * 60_000)
    expect(some.before).toBeUndefined()
    expect(some.days.filter((x) => x.isBefore)).toHaveLength(5)
    expect(some.days.map((x) => x.visits)).toEqual([
      0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0,
    ])
    const last = await hoursOf(times, { hours: 0.5 })
    expect(last.since).toBeUndefined()
    expect(last.before).toMatchObject({ visits: 1 })
    const none = await hoursOf([[null, null]], { hours: 1 })
    expect(none.headline.visits).toBe(0)
  })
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

it('tells how far those from each site get, and who came back the same day', async () => {
  const { newcomersFrom, facts } = await numbersOf([
    [{ ...newcomer, source: 'reddit.com', steps: ['data', 'team', 'run'] }],
    [{ ...newcomer, source: 'old.reddit.com', seconds: 4 }],
    [{ ...newcomer, source: 'google.com', steps: ['data'] }],
    [{ ...newcomer }],
    [{ source: 'google.com' }],
    [{ firsts: [], seconds: 20 }],
    [{ firsts: [], source: 'discord.com' }],
    // (a page that never started: nobody knows)
    [{ hadData: undefined, firsts: [] }],
  ])
  expect(newcomersFrom).toEqual([
    { name: 'Reddit', visits: 2, left: 1, data: 1, team: 1, run: 1 },
    { name: '', visits: 1, left: 0, data: 0, team: 0, run: 0 },
    { name: 'Google', visits: 1, left: 0, data: 1, team: 0, run: 0 },
  ])
  const source = (name) => named(facts.source, name)?.visits
  expect([source(''), source('same day')]).toEqual([2, 1])
  expect(named(facts.source, 'same day').seconds).toBe(20)
  expect(facts.source.reduce((sum, x) => sum + x.visits, 0)).toBe(8)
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

it("tells the MCP server's sessions apart from the sites' visits", async () => {
  const session = (tools, more = {}) => ({
    ...{ version: '2.9.0', lang: '', shown: '', firsts: [], seconds: 0 },
    ...{ pages: {}, uses: {}, hadData: undefined, runs: tools },
    ...more,
  })
  const at = (more) => ({
    ...{ site: 'mcp', country: '', device: '', os: 'Windows' },
    ...{ browser: 'Claude Code' },
    ...more,
  })
  const visits = [
    [{}],
    [
      session({
        simulate_team: { started: 3, done: 2, failed: { asked: 1 } },
        search_rotations: { started: 1, done: 1, seconds: [40] },
      }),
      at(),
    ],
    [session({ simulate_team: { started: 2, done: 2 } }), at({ back: 1 })],
    [session({ get_guide: { started: 1 } }), at({ back: 9, os: 'macOS' })],
  ]
  const { headline, mcp } = await numbersOf(visits, { days: 7, site: 'all' })
  expect(headline.visits).toBe(1)
  expect(mcp.headline).toMatchObject({ visits: 2, runs: 6, perDay: 2 / 7 })
  expect(mcp.days.map(({ runs }) => runs).slice(-2)).toEqual([2, 4])
  expect(named(mcp.runs, 'simulate_team')).toMatchObject({
    ...{ visits: 2, started: 5, done: 4, failed: 1 },
    whys: [{ label: 'Not possible as asked', times: 1 }],
  })
  expect(named(mcp.runs, 'search_rotations').usual).toBe(40)
  expect(mcp.apps).toEqual([{ name: 'Claude Code', visits: 2 }])
  expect(mcp.systems).toEqual([{ name: 'Windows', visits: 2 }])
  const all = await numbersOf(visits, { days: 0, site: 'all' })
  expect(all.mcp.headline).toMatchObject({ visits: 3, runs: 7 })
})

describe('who uses the MCP server', () => {
  const MINUTE = 60_000
  const session = (tools, more = {}) => ({
    ...{ version: '2.13.7', lang: '', shown: '', firsts: [], seconds: 0 },
    ...{ pages: {}, uses: {}, hadData: undefined, runs: tools },
    ...more,
  })
  const at = (minutes, more) => ({
    ...{ site: 'mcp', country: '', device: '', os: 'Linux' },
    ...{ browser: 'Command line', minute: NOW / MINUTE - minutes },
    ...more,
  })
  const once = (tool = 'simulate_team', done = 1) => ({
    [tool]: { started: 1, done },
  })

  it('takes the commands of an older version for one sitting while they go on', async () => {
    const { mcp } = await numbersOf(
      [
        [session(once()), at(300)],
        [session(once()), at(280)],
        [session(once('load_inventory')), at(255)],
        [session(once()), at(260, { os: 'Windows' })],
        [session(once()), at(200)],
      ],
      { days: 7, site: 'all' }
    )
    expect(mcp.headline).toMatchObject({ visits: 3, runs: 5 })
    expect(mcp.people).toEqual({ fresh: 0, back: 0, untold: 3 })
    expect(mcp.gear).toBe(1)
    expect(mcp.sizes.map(({ visits }) => visits)).toEqual([2, 1, 0, 0])
    expect(named(mcp.runs, 'simulate_team')).toMatchObject({
      visits: 3,
      started: 4,
    })
  })

  it('goes by what newer ones tell: each person once a day', async () => {
    const own = { device: 'computer', browser: 'Claude Code' }
    const { mcp } = await numbersOf(
      [
        [session(once(), { firsts: ['day', 'ever'] }), at(300, own)],
        [session(once()), at(295, own)],
        [
          session(once(), { firsts: ['day'] }),
          at(290, { ...own, browser: 'local-agent-mode-Stellar Optimizer' }),
        ],
        [
          session(once(), { firsts: ['day', 'ever'] }),
          at(100, { device: 'sandbox' }),
        ],
      ],
      { days: 7, site: 'all' }
    )
    expect(mcp.headline.visits).toBe(4)
    expect(mcp.days.at(-1).visitors).toBe(3)
    expect(mcp.people).toEqual({ fresh: 1, back: 1, untold: 1 })
    expect(mcp.hosts.map(({ visits }) => visits)).toEqual([3, 1])
    expect(mcp.apps.map(({ name }) => name)).toEqual([
      ...['Claude Code', 'Claude Desktop', 'Command line'],
    ])
  })
})
