// juanlab: the three teams of Stygian Onslaught, a fight's seconds: known, or undefined
import type { FightTeam, StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import type { BestTeamRow } from '../searchRows'
import { bossSeconds, rowSeconds } from './teamFight'

/** Hydro Tulpa: immune to Hydro */
const TULPA: StygianBoss = stygianBosses.find((b) => b.id === 1001061)!

/** A team dealing this damage per second against 10% RES, with no shred */
function fightOf(
  dps: Partial<Record<ElementWithPhyKey, number>>,
  over: Partial<FightTeam> = {}
): FightTeam {
  const res = Object.fromEntries(
    allElementWithPhyKeys.map((e) => [e, 0.1])
  ) as FightTeam['baseRes']
  return { dps, baseRes: res, effRes: res, stellarShare: 0, ...over }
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
