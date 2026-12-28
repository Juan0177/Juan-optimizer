import type { FightTeam } from '@genshin-optimizer/engine/fight'
import { enemyFight, stygianBosses } from '@genshin-optimizer/engine/fight'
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
  it('from no Energy, its first rotation comes first, unless its DPS has that one in it', () => {
    const slowStart = { ...enemy, fightSettings: { fullEnergy: false } }
    const opened = { ...team, opening: { dps: { pyro: 20_000 }, seconds: 20 } }
    const steady = fightObjective(slowStart, opened)!(score(100_000))!
    expect(steady.seconds).toBeCloseTo(20 + (3_000_000 - 400_000) / 100_000, 6)
    // (twice the damage: its first rotation's too)
    const faster = fightObjective(slowStart, opened)!(score(200_000))!
    expect(faster.seconds).toBeCloseTo(20 + (3_000_000 - 800_000) / 200_000, 6)
    const counted = fightObjective(slowStart, opened, true)!(score(100_000))!
    expect(counted.seconds).toBeCloseTo(30, 6)
  })
  it('its own shields decide a boss’s fight, not the shown rotation’s', () => {
    const { res: bossRes } = stygianBosses.find((b) => b.id === 1015061)!
      .phases[0]
    const boss = {
      enemyOverride: {
        enemyLevel: 105,
        ...Object.fromEntries(
          Object.entries(bossRes).map(([e, v]) => [`${e}_enemyRes_`, v])
        ),
      } as Record<string, number>,
      enemyPreset: 'stygian:1015061:regular',
      fightSettings: { fullEnergy: true },
    }
    const cycle = (windows: [number, number][]) => ({
      seconds: 20,
      radiance: [],
      nightsoul: [],
      cryoHits: [],
      shields: { any: windows, geoElectro: windows },
    })
    const up = cycle([[0, 20]])
    const shielded = { ...team, cycle: up, firstCycle: { full: up } }
    const scoreBoss = fightObjective(boss, shielded)!
    const applied = (own: ReturnType<typeof cycle>) => ({
      applications: {
        ...profile().applications!,
        cycle: own,
        firstCycle: { full: own },
      },
    })
    const without = scoreBoss(score(100_000, applied(cycle([]))))!
    const withOne = scoreBoss(score(100_000, applied(up)))!
    expect(withOne.seconds!).toBeLessThan(without.seconds! - 10)
  })
  it('none for a play not profiled for a fight, nor without the enemy’s HP', () => {
    expect(scoreFight(score(100_000, { elements: undefined }))).toBeUndefined()
    expect(fightObjective({ enemyOverride: {} }, team)).toBeUndefined()
  })
})
