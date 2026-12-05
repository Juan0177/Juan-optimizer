import type { FightTeam } from '@genshin-optimizer/engine/fight'
import { enemyFight } from '@genshin-optimizer/engine/fight'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { fightObjective } from '../rotationFightObjective'
import type { RotationProfile } from '../rotationProfile'

const res = Object.fromEntries(
  allElementWithPhyKeys.map((e) => [e, 0.1])
) as Record<ElementWithPhyKey, number>
const team: FightTeam = {
  dps: { pyro: 60_000, hydro: 40_000 },
  baseRes: res,
  effRes: res,
}
const enemy = { enemyOverride: {}, enemyHp: 3_000_000 }
const profile = (more: Partial<RotationProfile> = {}): RotationProfile => ({
  field: {},
  damage: {},
  bursts: {},
  buffs: {},
  catches: {},
  elements: { pyro: 0.6, hydro: 0.4 },
  applications: {
    gauge: {},
    electroHits: { stellar: 0, units: 0, plain: 0 },
    wardSeconds: Number.POSITIVE_INFINITY,
  },
  ...more,
})
const score = (
  dps: number,
  more?: Partial<RotationProfile>
): RotationScore => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
  profile: profile(more),
})

describe('a rotation’s fight against the tab’s enemy', () => {
  const scoreFight = fightObjective(enemy, team)!
  it('the enemy’s HP over its clear time, as the fight model works it out', () => {
    const fought = scoreFight(score(100_000))!
    const shown = enemyFight(enemy, team)!
    expect(fought.seconds).toBeCloseTo(shown.seconds!, 6)
    expect(fought.dps).toBeCloseTo(enemy.enemyHp / shown.seconds!, 6)
  })
  it('a rotation with more damage clears sooner and ranks higher', () => {
    const slower = scoreFight(score(100_000))!
    const faster = scoreFight(score(120_000))!
    expect(faster.seconds!).toBeLessThan(slower.seconds!)
    expect(faster.dps).toBeGreaterThan(slower.dps)
  })
  it('none for a play not profiled for a fight, nor without the enemy’s HP', () => {
    expect(scoreFight(score(100_000, { elements: undefined }))).toBeUndefined()
    expect(fightObjective({ enemyOverride: {} }, team)).toBeUndefined()
  })
})
