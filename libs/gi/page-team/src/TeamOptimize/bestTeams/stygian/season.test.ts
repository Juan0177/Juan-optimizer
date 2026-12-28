// juanlab: the three teams of Stygian Onslaught, tests of the season's bosses and their enemies
import {
  appliedStygianPreset,
  startsWithoutEnergy,
  stygianBosses,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  asksForTeam,
  bossEnemy,
  canBeat,
  canFreeze,
  hpOverDps,
  levelOf,
  neutralEnemy,
  playClasses,
  seasonShown,
} from './season'

const shown = seasonShown('2026-12-24')!

describe('seasonShown', () => {
  it('the season on that day, its bosses in the season’s order', () => {
    expect(shown.bosses.map((b) => b.id)).toEqual([1014061, 1012063, 1009061])
    expect(shown.season.bosses).toEqual([1014061, 1012063, 1009061])
    expect(shown.upcoming).toBe(false)
  })

  it('the next one before the first starts', () => {
    const next = seasonShown('2000-01-01')!
    expect(next.upcoming).toBe(true)
    expect(next.season.start > '2000-01-01').toBe(true)
    expect(next.bosses).toHaveLength(3)
  })

  it.each([
    ['2026-12-18', 5269013],
    ['2026-12-19', 5269014],
    ['2027-02-02', 5269014],
    ['2027-02-03', 5269015],
    ['2027-03-17', undefined],
  ])('changes on its first day, ends on its last: %s, %s', (date, id) => {
    expect(seasonShown(date)?.season.id).toBe(id)
  })

  it('none past the last one known', () => {
    expect(seasonShown('2030-01-01')).toBeUndefined()
  })
})

describe('the enemies', () => {
  it('every boss, as its preset at the difficulty', () => {
    for (const boss of stygianBosses)
      for (const difficulty of ['fearless', 'dire'] as const) {
        const applied = appliedStygianPreset(bossEnemy(boss, difficulty))!
        expect(applied.boss).toBe(boss)
        expect(applied.phase.key).toBe(boss.main)
        expect(applied.difficulty).toBe(difficulty)
      }
  })

  it('the neutral one: the difficulty’s level, no preset, no Energy at the start', () => {
    const enemy = neutralEnemy('fearless', true)
    expect(startsWithoutEnergy(enemy)).toBe(true)
    expect(enemy).toEqual({
      enemyOverride: { enemyLevel: levelOf('fearless') },
      fightSettings: { fullEnergy: false },
      freezeImmune: true,
    })
    expect(neutralEnemy('dire', false)).toMatchObject({
      enemyOverride: { enemyLevel: levelOf('dire') },
      freezeImmune: false,
    })
    expect([levelOf('fearless'), levelOf('dire')]).toEqual([105, 110])
  })
})

describe('the play classes', () => {
  it('bosses that agree on freezing, the largest class first', () => {
    expect(playClasses(shown.bosses)).toEqual([
      { freezeImmune: true, bosses: [0, 1] },
      { freezeImmune: false, bosses: [2] },
    ])
    const [immune, , wolf] = shown.bosses as [never, never, never]
    expect(playClasses([immune, wolf, wolf])).toEqual([
      { freezeImmune: false, bosses: [1, 2] },
      { freezeImmune: true, bosses: [0] },
    ])
    expect(playClasses([wolf])).toEqual([{ freezeImmune: false, bosses: [0] }])
  })

  it.each<[boolean, CharacterKey[]]>([
    [true, ['KamisatoAyaka', 'Shenhe', 'SangonomiyaKokomi', 'KaedeharaKazuha']],
    [true, ['KamisatoAyaka', 'TravelerHydro']],
    [false, ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']],
    [false, ['KamisatoAyaka', 'Shenhe']],
  ])('a team can freeze: %s, %s', (expected, members) => {
    expect(canFreeze(members)).toBe(expected)
  })
})

it('hpOverDps: the bosses whose fight is not modelled', () => {
  expect(hpOverDps(1004062)).toBe(true)
  expect(hpOverDps(1009061)).toBe(false)
  expect(hpOverDps(1014061)).toBe(false)
})

it.each<[boolean, CharacterKey[]]>([
  [true, ['HuTao', 'KaedeharaKazuha', 'Xingqiu', 'Zhongli']],
  [true, ['Wanderer', 'Faruzan', 'Fischl', 'Zhongli']],
  [false, ['HuTao', 'RaidenShogun', 'Xingqiu', 'Zhongli']],
  [false, ['Wanderer', 'Faruzan', 'Layla', 'Mona']],
])('the Glacial Wolf takes Anemo with Pyro or Electro: %s, %s', (expected, members) => {
  expect(asksForTeam(1009061)).toBe(true)
  expect(canBeat(1009061, members)).toBe(expected)
  expect(asksForTeam(1014061)).toBe(false)
  expect(canBeat(1014061, members)).toBe(true)
})
