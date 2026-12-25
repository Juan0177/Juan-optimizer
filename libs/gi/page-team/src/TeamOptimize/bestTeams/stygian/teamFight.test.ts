// juanlab: the three teams of Stygian Onslaught, a fight's seconds: known, or undefined
import type { FightTeam, StygianBoss } from '@genshin-optimizer/engine/fight'
import { MOONGECKO_BOSS, stygianBosses } from '@genshin-optimizer/engine/fight'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it, vi } from 'vitest'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import type { BestTeamRow } from '../searchRows'
import { bossSeconds, otherRes, rowSeconds, settledSeconds } from './teamFight'

/** Hydro Tulpa: immune to Hydro */
const TULPA: StygianBoss = stygianBosses.find((b) => b.id === 1001061)!

/** A team dealing this damage per second against 10% RES, with no shred, from the start on */
function fightOf(
  dps: Partial<Record<ElementWithPhyKey, number>>,
  over: Partial<FightTeam> = {}
): FightTeam {
  const res = Object.fromEntries(
    allElementWithPhyKeys.map((e) => [e, 0.1])
  ) as FightTeam['baseRes']
  return {
    dps,
    baseRes: res,
    effRes: res,
    stellarShare: 0,
    opening: { dps, seconds: 20 },
    ...over,
  }
}

describe('bossSeconds', () => {
  it('an immune element gives no time, not NaN', () => {
    expect(
      bossSeconds(fightOf({ hydro: 100_000 }), TULPA, 'fearless')
    ).toBeUndefined()
    const seconds = bossSeconds(
      fightOf({ hydro: 100_000, pyro: 100_000 }),
      TULPA,
      'fearless'
    )
    expect(seconds).toBeGreaterThan(0)
    // (the Pyro damage alone, against the same 10% RES)
    expect(seconds).toBeCloseTo(TULPA.hp.fearless / 100_000, 6)
  })

  it('no damage, or more than 600 s: no time either', () => {
    expect(bossSeconds(fightOf({}), TULPA, 'fearless')).toBeUndefined()
    expect(
      bossSeconds(fightOf({ pyro: 10_000 }), TULPA, 'fearless')
    ).toBeUndefined()
  })

  it('the difficulty’s HP, from no Energy: the first rotation at its own damage', () => {
    const fight = fightOf(
      { pyro: 100_000 },
      { opening: { dps: { pyro: 50_000 }, seconds: 20 } }
    )
    const left = (hp: number) => 20 + (hp - 20 * 50_000) / 100_000
    expect(bossSeconds(fight, TULPA, 'fearless')).toBeCloseTo(
      left(TULPA.hp.fearless),
      6
    )
    expect(bossSeconds(fight, TULPA, 'dire')).toBeCloseTo(
      left(TULPA.hp.dire),
      6
    )
  })

  it('a fight that lost its first rotation: no time, not one from full Energy', () => {
    const dps = { pyro: 100_000 }
    expect(bossSeconds(fightOf(dps), TULPA, 'fearless')).toBeGreaterThan(0)
    const lost = fightOf(dps, { opening: undefined })
    expect(bossSeconds(lost, TULPA, 'fearless')).toBeUndefined()
  })

  it('the Moongecko: no time without the damage in its cocoon, or without the one after it', () => {
    const moongecko = stygianBosses.find((b) => b.id === MOONGECKO_BOSS)!
    const dps = { pyro: 200_000 }
    const seconds = (over: Partial<FightTeam>) =>
      bossSeconds(fightOf(dps, over), moongecko, 'fearless')
    expect(seconds({ cocooned: dps, disentangled: dps })).toBeGreaterThan(0)
    expect(seconds({ disentangled: dps })).toBeUndefined()
    expect(seconds({ cocooned: dps })).toBeUndefined()
    // (no other boss reads them)
    expect(bossSeconds(fightOf(dps), TULPA, 'fearless')).toBeGreaterThan(0)
  })
})

describe('otherRes: whether the damage has to be worked out again against the boss', () => {
  // (Cryo -30%, every other RES 10%)
  const shellspinner = stygianBosses.find((b) => b.id === 1014061)!
  const other = (fight: FightTeam) => otherRes(fight, shellspinner, 'fearless')

  it('an element it deals damage with', () => {
    expect(other(fightOf({ cryo: 50_000, hydro: 50_000 }))).toBe(true)
    expect(other(fightOf({ pyro: 50_000, hydro: 50_000 }))).toBe(false)
  })

  it('under 1% of the damage: not, nor of the first rotation’s', () => {
    expect(other(fightOf({ cryo: 900, pyro: 99_100 }))).toBe(false)
    expect(other(fightOf({ cryo: 1_100, pyro: 98_900 }))).toBe(true)
    const opening = { dps: { cryo: 1_000, pyro: 9_000 }, seconds: 20 }
    expect(other(fightOf({ pyro: 100_000 }, { opening }))).toBe(true)
  })

  it('a run on the boss itself, or on one with the same RES: not', () => {
    const own = fightOf({ cryo: 100_000 })
    own.baseRes = { ...own.baseRes, cryo: -0.3 }
    expect(other(own)).toBe(false)
  })

  it('an element the run’s enemy is immune to: always, how much it deals is not known', () => {
    const fight = fightOf({ cryo: 0, pyro: 100_000 })
    fight.baseRes = { ...fight.baseRes, hydro: Number.POSITIVE_INFINITY }
    expect(other(fight)).toBe(true)
    expect(otherRes(fight, TULPA, 'fearless')).toBe(false)
  })
})

describe('settledSeconds', () => {
  /** A fight whose time with each state is `times`', and whose time gives the state `next` says */
  function fight(
    times: Record<string, number | undefined>,
    next: (seconds: number | undefined) => string | undefined
  ) {
    const evaluate = vi.fn(async (state: string | undefined) => {
      const seconds = times[state ?? 'none']
      return { estimate: seconds === undefined ? undefined : { seconds } }
    })
    return {
      evaluate,
      seconds: settledSeconds({
        first: { seconds: times['none']! },
        statesOf: (estimate) => next(estimate?.seconds),
        evaluate,
      }),
    }
  }

  it('evaluated again until the states stay', async () => {
    const { evaluate, seconds } = fight({ none: 100, a: 90, b: 88 }, (s) =>
      s === 100 ? 'a' : 'b'
    )
    expect(await seconds).toBe(88)
    expect(evaluate.mock.calls).toEqual([['a'], ['b']])
  })

  it('no states: the time as it is', async () => {
    const { evaluate, seconds } = fight({ none: 100 }, () => undefined)
    expect(await seconds).toBe(100)
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('two states taking turns: the one in force when the other comes back, as on the page', async () => {
    const { evaluate, seconds } = fight({ none: 100, a: 90, b: 95 }, (s) =>
      s === 90 ? 'b' : 'a'
    )
    expect(await seconds).toBe(95)
    expect(evaluate.mock.calls).toEqual([['a'], ['b']])
  })

  it('never settled: 8 evaluations, and the slowest time seen', async () => {
    const run = async (times: (number | undefined)[]) => {
      let i = 0
      const evaluate = vi.fn(async () => {
        const seconds = times[i++]
        return { estimate: seconds === undefined ? undefined : { seconds } }
      })
      const seconds = await settledSeconds({
        first: { seconds: 80 },
        statesOf: () => i,
        evaluate,
      })
      expect(evaluate).toHaveBeenCalledTimes(8)
      return seconds
    }
    expect(await run([90, 85, 97, 84, 83, 82, 81, 70])).toBe(97)
    expect(await run([70, 71, 72, 73, 74, 75, 76, 77])).toBe(80)
    // (over 600 s once: slower than any time)
    expect(await run([90, 85, undefined, 84, 83, 82, 81, 70])).toBeUndefined()
  })

  it('cancelled: no time', async () => {
    const seconds = await settledSeconds({
      first: { seconds: 100 },
      statesOf: () => 'a',
      evaluate: async () => undefined,
    })
    expect(seconds).toBeUndefined()
  })
})

it('rowSeconds: a row whose rotation was not played has no time against any boss', async () => {
  const seconds = await rowSeconds({
    setting: {} as SearchSetting,
    team: { teamOpt: {} } as CandidateTeam,
    row: { result: {} } as BestTeamRow,
    bosses: [TULPA, TULPA],
    difficulty: 'fearless',
  })
  expect(seconds).toEqual([undefined, undefined])
})
