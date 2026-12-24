import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FindBestTeamsArgs } from './search'
import { findBestTeams } from './search'
import { SEARCH_BUDGET_SECONDS } from './searchSizes'
import {
  A,
  B,
  C,
  choosing,
  companions,
  companionsOf,
  mocked,
  resultOf,
  SHORT,
  searchCase,
  trio,
} from './testRuns'

let database: ArtCharDatabase
let args: Omit<FindBestTeamsArgs, 'run'>

beforeEach(() => {
  vi.clearAllMocks()
  ;({ database, args } = searchCase())
})

describe('the time a search takes', () => {
  /** `count` teams, the best estimate last; the open team's the worst */
  const others: CharacterKey[] = [
    'Yelan',
    'Xingqiu',
    'Bennett',
    'Zhongli',
    'Layla',
    'Diona',
    'Sucrose',
    'Fischl',
  ]
  const trios = others.flatMap((a, i) =>
    others
      .slice(i + 1)
      .flatMap((b, j) =>
        others.slice(i + j + 2).map((c): CharacterKey[] => ['HuTao', a, b, c])
      )
  )
  const timed = (count: number, cost: (stage: string, n: number) => number) => {
    let ms = 0
    let n = 0
    const starts: { stage: string; at: number; team: string }[] = []
    // (but the first: all on real builds, run once)
    const teams = trios.slice(1, count + 1)
    const openTeamId = database.teams.new({
      loadoutData: teams.at(-1)!.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as never,
    })
    const run = mocked(async (a) => {
      const stage = a.skipRankings ? 'estimate' : 'full'
      const team = companions(a)
      starts.push({ stage, at: ms / 1000, team })
      ms += cost(stage, n++) * 1000
      const place = teams.findIndex((t) => trio(...t.slice(1)) === team)
      return resultOf(a, place === count - 1 ? 1 : 100 + place)
    })
    return {
      starts,
      open: trio(...teams.at(-1)!.slice(1)),
      seconds: () => ms / 1000,
      of: (stage: string) => starts.filter((s) => s.stage === stage),
      search: (selection = 0) =>
        findBestTeams({
          ...args,
          openTeamId,
          run,
          now: () => ms,
          choose: async (a) => {
            ms += selection * 1000
            return choosing(teams)(a)
          },
        }),
    }
  }

  it('at the reference pace: 40 estimates, a full run of those that may reach the top 3', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 10.4 : 2.6))
    const out = await t.search()
    expect(t.of('estimate')).toHaveLength(40)
    // (third: 136; 0.975 of 126 and up over 0.9 reach it: 13 teams, and the open one)
    expect(t.of('full')).toHaveLength(14)
    expect(t.starts[0]!.team).toBe(t.open)
    // (after the top 3)
    expect(t.of('full')[3]!.team).toBe(t.open)
    expect(out).toMatchObject({ budgetCut: false, close: 0 })
    expect(out.rows.map((r) => r.stage)).toEqual([
      ...Array(14).fill('full'),
      ...Array(26).fill('estimate'),
    ])
    expect(out.rows[13]!.current).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('tells how many teams that may reach the top 3 it had no time for', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 20 : 2.6))
    const out = await t.search()
    // (196 s after the estimates: 9 runs, one the open team's, of the 13)
    expect(t.of('full')).toHaveLength(9)
    expect(out).toMatchObject({ budgetCut: true, close: 5 })
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('stops estimating in time for three full runs', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 60 : 15))
    const out = await t.search()
    // (their half of the time would hold 10)
    expect(t.of('estimate')).toHaveLength(8)
    expect(t.of('full')).toHaveLength(3)
    expect(t.seconds()).toBe(SEARCH_BUDGET_SECONDS)
    expect(out).toMatchObject({ budgetCut: true, interrupted: false, tried: 8 })
    expect(out.left.notTried).toBe(32)
  })

  it('the choice of the candidates counts in the estimates’ time', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 10.4 : 2.6))
    await t.search(100)
    // (19 of 2.6 s in the 50 s left)
    expect(t.of('estimate')).toHaveLength(19)
  })

  it('a slow machine: the open team and 5 more, the top 3 whatever it takes', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 80 : 20))
    const out = await t.search(5)
    expect(t.of('estimate')).toHaveLength(6)
    expect(t.of('full')).toHaveLength(3)
    expect(t.of('full').map((s) => s.team)).not.toContain(t.open)
    // (no more than that: 5 + 6 x 20 + 3 x 80)
    expect(t.seconds()).toBe(365)
    expect(out.budgetCut).toBe(true)
  })

  it('runs that get slower midway start none that would pass the budget', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? (n > 44 ? 45 : 10) : 2.6
    )
    const out = await t.search()
    // (5 of 10 s, then 3 of 45)
    expect(t.of('full')).toHaveLength(8)
    expect(out.budgetCut).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('estimates that get slower stop within their half', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? 10 : n > 9 ? 15 : 2.6
    )
    await t.search()
    const last = t.of('estimate').at(-1)!
    expect(last.at + 15).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS / 2)
    expect(t.of('estimate').length).toBeLessThan(40)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })
})

describe('the full runs', () => {
  type Figure = Parameters<typeof resultOf>[1]
  type Shorts = Parameters<typeof resultOf>[2]
  const found = async (
    figures: Record<string, Figure>,
    shorts: Record<string, Shorts> = {},
    fails?: string
  ) => {
    const run = mocked(async (a) => {
      const team = companions(a)
      if (team === fails && !a.skipRankings) throw new Error('no solution')
      return resultOf(a, figures[team]!, shorts[team])
    })
    const out = await findBestTeams({ ...args, run })
    return {
      out,
      order: out.rows.map((r) => companionsOf(r.members)),
      fulls: run.mock.calls
        .filter(([a]) => !a.skipRankings)
        .map(([a]) => companions(a)),
    }
  }

  it('decide the order, whatever the estimates said', async () => {
    const { out, order } = await found({
      [A]: { estimate: 700, full: 900 },
      [B]: 800,
      [C]: { estimate: 880, full: 750 },
      [SHORT]: { estimate: 860, full: 600 },
    })
    expect(order).toEqual([A, B, C, SHORT])
    expect(out.rows.map((r) => r.dps)).toEqual([900, 800, 750, 600])
  })

  it('a team of real builds has its figure from one run, a full one', async () => {
    const { out, fulls } = await found({ [A]: 9, [B]: 8, [C]: 7, [SHORT]: 6 })
    expect(fulls).not.toContain(B)
    expect(out.rows.find((r) => companionsOf(r.members) === B)!.stage).toBe(
      'full'
    )
  })

  it('leave out a team too far below the third', async () => {
    const { out, order, fulls } = await found({
      [A]: 900,
      [B]: 800,
      [C]: 700,
      // (629 over 0.9 is 699; 630 would do)
      [SHORT]: { estimate: 629, full: 5000 },
    })
    expect(fulls).toEqual([A, C])
    expect(order.at(-1)).toBe(SHORT)
    expect(out.rows.at(-1)!.stage).toBe('estimate')
    expect(out.close).toBe(0)
  })

  it('a finalist short of ER only in its full run goes last, the next takes its place', async () => {
    const { out, order, fulls } = await found(
      { [A]: 900, [B]: 800, [C]: 700, [SHORT]: 300 },
      { [A]: { estimate: [], full: ['Zhongli'] } }
    )
    expect(fulls).toContain(SHORT)
    expect(order).toEqual([B, C, SHORT, A])
    expect(out.rows.at(-1)!.erShort).toEqual(['Zhongli'])
  })

  it('one that fails is counted, the next takes its place', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { out, order } = await found(
      { [A]: 900, [B]: 800, [C]: 700, [SHORT]: 300 },
      {},
      A
    )
    error.mockRestore()
    expect(order).toEqual([B, C, SHORT])
    expect(out.rows.every((r) => r.stage === 'full')).toBe(true)
    expect(out).toMatchObject({ tried: 3, left: { failed: 1 } })
  })

  it('look once at the best estimate short of ER: they may fix it', async () => {
    const { order } = await found(
      { [A]: 900, [B]: 800, [C]: 700, [SHORT]: 1200 },
      { [SHORT]: { estimate: ['Zhongli'], full: [] } }
    )
    expect(order).toEqual([SHORT, A, B, C])
  })

  it('all the teams short of ER: by DPS, the top 3 in full', async () => {
    const short: Shorts = ['HuTao']
    const { out, order } = await found(
      { [A]: 900, [B]: 800, [C]: 700, [SHORT]: 300 },
      { [A]: short, [B]: short, [C]: short, [SHORT]: short }
    )
    expect(order).toEqual([A, B, C, SHORT])
    expect(out.rows.slice(0, 3).every((r) => r.stage === 'full')).toBe(true)
  })
})
