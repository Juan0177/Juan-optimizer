import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shareDone } from './DialogParts'
import type { BestTeamsProgress, FindBestTeamsArgs } from './search'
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
  const timed = (
    count: number,
    cost: (stage: string, n: number) => number,
    /** The places of the teams whose estimate is short of Energy Recharge */
    short: (place: number) => boolean = () => false,
    /** The places of those with an adapted rotation */
    adapted: (place: number) => boolean = () => false
  ) => {
    const seen: BestTeamsProgress[] = []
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
    const placeOf = (team: string) =>
      teams.findIndex((t) => trio(...t.slice(1)) === team)
    const run = mocked(async (a) => {
      const stage = a.skipRankings ? 'estimate' : 'full'
      const team = companions(a)
      starts.push({ stage, at: ms / 1000, team })
      ms += cost(stage, n++) * 1000
      const place = placeOf(team)
      return resultOf(a, place === count - 1 ? 1 : 100 + place, {
        estimate: short(place) ? ['HuTao'] : [],
        full: [],
      })
    })
    return {
      seen,
      /** The full runs' places: the best has the highest */
      places: () =>
        starts.filter((s) => s.stage === 'full').map((s) => placeOf(s.team)),
      placeOf,
      starts,
      open: trio(...teams.at(-1)!.slice(1)),
      seconds: () => ms / 1000,
      of: (stage: string) => starts.filter((s) => s.stage === stage),
      search: (selection = 0) =>
        findBestTeams({
          ...args,
          openTeamId,
          run,
          onProgress: (p) => seen.push(p),
          now: () => ms,
          choose: async (a) => {
            ms += selection * 1000
            const found = await choosing(teams)(a)
            return {
              ...found,
              candidates: found.candidates.map((c, i) =>
                adapted(i)
                  ? { ...c, rotation: { ...c.rotation, kind: 'adapted' } }
                  : c
              ),
            }
          },
        }),
    }
  }

  it('at the reference pace: 40 estimates, a full run of those that may reach the top 5', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 10.4 : 2.6))
    const out = await t.search()
    expect(t.of('estimate')).toHaveLength(40)
    // (the best of the first six; the top 5; the open one; those whose estimate, by how many TC
    // members they have, may be of 134 or more)
    expect(t.places()).toEqual([
      4, 38, 37, 36, 35, 39, 34, 33, 32, 31, 30, 29, 28,
    ])
    expect(t.starts[0]!.team).toBe(t.open)
    // (after the top 5)
    expect(t.of('full')[5]!.team).toBe(t.open)
    expect(out).toMatchObject({ budgetCut: false, close: 0 })
    expect(out.rows.map((r) => r.stage)).toEqual([
      ...Array(13).fill('full'),
      ...Array(27).fill('estimate'),
    ])
    expect(out.rows[12]!.current).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('tells how many teams that may reach the top 5 it had no time for', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 20 : 2.6))
    const out = await t.search()
    expect(t.of('full')).toHaveLength(12)
    expect(out).toMatchObject({ budgetCut: true, close: 1 })
    // (only full runs were cut)
    expect(out.left.outOfTime).toBe(0)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('stops estimating in time for five full runs', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 45 : 15))
    const out = await t.search()
    // (their half of the time would hold 12)
    expect(t.of('estimate')).toHaveLength(9)
    expect(t.of('full')).toHaveLength(5)
    expect(t.seconds()).toBe(SEARCH_BUDGET_SECONDS)
    expect(out).toMatchObject({ budgetCut: true, interrupted: false, tried: 9 })
    expect(out.left).toMatchObject({ notTried: 31, outOfTime: 31 })
  })

  it('the choice of the candidates counts in the estimates’ time', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 10.4 : 2.6))
    await t.search(100)
    // (30 of 2.6 s in the 80 s left, the full run among them not counted)
    expect(t.of('estimate')).toHaveLength(30)
  })

  it('a slow machine: the open team and 5 more, the top 5 whatever it takes', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 80 : 20))
    const out = await t.search(5)
    expect(t.of('estimate')).toHaveLength(6)
    expect(t.of('full')).toHaveLength(5)
    expect(t.of('full').map((s) => s.team)).not.toContain(t.open)
    // (no more than that: 5 + 6 x 20 + 5 x 80)
    expect(t.seconds()).toBe(525)
    expect(out.budgetCut).toBe(true)
  })

  it('a full run far longer than the estimates tell stops them at the least', async () => {
    const t = timed(40, (stage) => (stage === 'full' ? 90 : 10))
    await t.search()
    expect(t.of('estimate')).toHaveLength(6)
    expect(t.of('full')).toHaveLength(5)
    expect(t.seconds()).toBe(510)
  })

  it('runs the best of the first six in full at once, once, and not the open team', async () => {
    const t = timed(12, (stage) => (stage === 'full' ? 10.4 : 2.6))
    const out = await t.search()
    expect(t.starts.slice(0, 8).map((s) => s.stage)).toEqual([
      ...Array(6).fill('estimate'),
      'full',
      'estimate',
    ])
    expect(t.places()[0]).toBe(4)
    expect(t.places().filter((p) => p === 4)).toHaveLength(1)
    expect(t.of('estimate')).toHaveLength(12)
    expect(out.rows.find((r) => r.dps === 104)!.stage).toBe('full')
  })

  it('leaves out of that first full run the teams short of ER', async () => {
    const t = timed(
      12,
      () => 1,
      (place) => place === 4
    )
    await t.search()
    expect(t.places()[0]).toBe(3)
  })

  it('has no such run while all are short of ER, but as soon as one is not', async () => {
    const t = timed(
      12,
      () => 1,
      (place) => place !== 6
    )
    await t.search()
    // (the open team and places 0 to 6: the eighth)
    expect(t.starts.findIndex((s) => s.stage === 'full')).toBe(8)
    expect(t.places()[0]).toBe(6)
  })

  it('the progress never goes back within a stage', async () => {
    for (const cost of [
      (stage: string) => (stage === 'full' ? 10.4 : 2.6),
      (stage: string, n: number) => (stage === 'full' ? 20 : n < 9 ? 12 : 3),
    ]) {
      const t = timed(40, cost)
      await t.search()
      expect(new Set(t.seen.map((p) => p.stage)).size).toBe(2)
      for (const stage of ['estimate', 'full']) {
        const of = t.seen.filter((p) => p.stage === stage)
        for (const [i, p] of of.entries()) {
          const before = of[i - 1]
          expect(p.total).toBeGreaterThanOrEqual(p.done)
          if (!before) continue
          expect(p.done).toBeGreaterThanOrEqual(before.done)
          expect(p.done / p.total).toBeGreaterThanOrEqual(
            before.done / before.total
          )
        }
      }
      // (nor does the bar's over the whole search, the full run among the estimates included)
      const shares = t.seen.map((p) => shareDone(p)!)
      expect(shares).toEqual([...shares].sort((a, b) => a - b))
      expect(shares.at(-1)).toBe(1)
    }
  })

  it('with time for few teams, the adapted rotations wait for 8 ready ones', async () => {
    /** Which estimates, in order, were of adapted rotations (the last places' but the open's) */
    const places = async (estimate: number) => {
      const isAdapted = (place: number) => place >= 30 && place < 39
      const t = timed(
        40,
        (stage) => (stage === 'full' ? 12 : estimate),
        undefined,
        isAdapted
      )
      await t.search()
      const teams = t.of('estimate').map((s) => s.team)
      expect(new Set(teams).size).toBe(teams.length)
      return teams.flatMap((team, i) => (isAdapted(t.placeOf(team)) ? [i] : []))
    }
    // (18 estimates in their 180 s; then all 40)
    expect(await places(10)).toEqual([9, 14])
    expect((await places(2.6)).slice(0, 3)).toEqual([5, 10, 15])
  })

  it('runs that get slower midway start none that would pass the budget', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? (n > 44 ? 45 : 10) : 2.6
    )
    const out = await t.search()
    // (5 of 10 s, then 4 of 45)
    expect(t.of('full')).toHaveLength(9)
    expect(out.budgetCut).toBe(true)
    expect(t.seconds()).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('estimates that get slower stop within their half', async () => {
    const t = timed(40, (stage, n) =>
      stage === 'full' ? 10 : n > 9 ? 15 : 2.6
    )
    await t.search()
    const last = t.of('estimate').at(-1)!
    // (the full run among them is not of that half)
    const inFull = 10 * t.of('full').filter((s) => s.at < last.at).length
    expect(inFull).toBe(10)
    expect(last.at + 15 - inFull).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS / 2)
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
    fails?: string,
    over: Partial<FindBestTeamsArgs> = {}
  ) => {
    const run = mocked(async (a) => {
      const team = companions(a)
      if (team === fails && !a.skipRankings) throw new Error('no solution')
      return resultOf(a, figures[team]!, shorts[team])
    })
    const out = await findBestTeams({ ...args, ...over, run })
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

  it('leave out a team too far below the fifth', async () => {
    const D = trio('Layla', 'Yelan', 'Xingqiu')
    const E = trio('Layla', 'Xingqiu', 'Bennett')
    const { out, order, fulls } = await found(
      {
        [A]: 900,
        [B]: 800,
        [C]: 700,
        [D]: 690,
        [E]: 680,
        // (one TC member: 658 over 0.97 is 678)
        [SHORT]: { estimate: 658, full: 5000 },
      },
      {},
      undefined,
      {
        choose: choosing(
          [A, B, C, D, E, SHORT].map((t) => [
            'HuTao',
            ...(t.split(',') as CharacterKey[]),
          ])
        ),
      }
    )
    expect([...fulls].sort()).toEqual([A, C, D, E].sort())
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

  it('all the teams short of ER: by DPS, all in full', async () => {
    const short: Shorts = ['HuTao']
    const { out, order } = await found(
      { [A]: 900, [B]: 800, [C]: 700, [SHORT]: 300 },
      { [A]: short, [B]: short, [C]: short, [SHORT]: short }
    )
    expect(order).toEqual([A, B, C, SHORT])
    expect(out.rows.every((r) => r.stage === 'full')).toBe(true)
  })
})
