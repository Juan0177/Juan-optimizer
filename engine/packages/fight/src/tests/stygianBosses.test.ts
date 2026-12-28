import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { StygianPhaseKey } from '../stygianBosses'
import {
  appliedStygianPreset,
  currentStygianSeason,
  nextStygianSeason,
  stygianBosses,
  stygianDifficulties,
  stygianEnemy,
  stygianPresetKey,
  stygianSeasons,
} from '../stygianBosses'
import { atMainPhase, stygianFightModelled } from '../stygianFights'

describe('Stygian Onslaught presets', () => {
  it("has every season's bosses, each with a phase's RES for every element", () => {
    expect(stygianSeasons.length).toBe(15)
    const ids = new Set(stygianSeasons.flatMap((s) => s.bosses))
    expect(stygianBosses.map((b) => b.id).sort()).toEqual([...ids].sort())
    for (const boss of stygianBosses) {
      expect(boss.phases.some((p) => p.key === boss.main)).toBe(true)
      for (const phase of boss.phases)
        expect(Object.keys(phase.res).sort()).toEqual(
          [...allElementWithPhyKeys].sort()
        )
    }
    expect(stygianDifficulties.map((d) => d.level)).toEqual([105, 110])
  })

  it('sets the level and RES, an immunity as the editor does', () => {
    const wavebinder = stygianEnemy(1013061, 'regular', 110)
    expect(wavebinder).toEqual({
      enemyLevel: 110,
      physical_enemyRes_: 10,
      anemo_enemyRes_: 10,
      geo_enemyRes_: 10,
      electro_enemyRes_: -10,
      dendro_enemyRes_: 10,
      hydro_enemyRes_: 70,
      pyro_enemyRes_: 10,
      cryo_enemyRes_: 10,
    })
    expect(stygianEnemy(1001061, 'regular', 105).hydro_enemyRes_).toBe(
      Number.MAX_VALUE
    )
    // (the dump and the wiki over stygian.moe: Anemo 50%)
    expect(stygianEnemy(1011062, 'regular', 110).anemo_enemyRes_).toBe(50)
  })

  it('is shown while the enemy still has its RES, at the difficulty of its level', () => {
    const enemyOverride = {
      ...stygianEnemy(1013061, 'shielded', 105),
      enemyDefRed_: 0,
    }
    const enemyPreset = stygianPresetKey(1013061, 'shielded')
    const applied = appliedStygianPreset({ enemyOverride, enemyPreset })!
    expect([applied.boss.id, applied.phase.key, applied.difficulty]).toEqual([
      1013061,
      'shielded',
      'fearless',
    ])
    // another level: still the boss, no difficulty
    expect(
      appliedStygianPreset({
        enemyOverride: { ...enemyOverride, enemyLevel: 100 },
        enemyPreset,
      })?.difficulty
    ).toBeUndefined()
    // a RES edited by hand: the user's own enemy
    expect(
      appliedStygianPreset({
        enemyOverride: { ...enemyOverride, hydro_enemyRes_: 129 },
        enemyPreset,
      })
    ).toBeUndefined()
    expect(appliedStygianPreset({ enemyOverride })).toBeUndefined()
    expect(
      appliedStygianPreset({ enemyOverride, enemyPreset: 'stygian:1:regular' })
    ).toBeUndefined()
  })

  it('knows the season on', () => {
    expect(currentStygianSeason('2026-11-17')?.bosses).toEqual([
      1013061, 1006063, 1008061,
    ])
    expect(currentStygianSeason('2025-06-01')).toBeUndefined()
  })
  it('knows the next season before it starts', () => {
    expect(nextStygianSeason('2026-12-18')?.bosses).toEqual([
      1014061, 1012063, 1009061,
    ])
    expect(currentStygianSeason('2026-12-18')?.id).toBe(5269013)
    expect(nextStygianSeason('2026-12-23')?.bosses).toEqual([
      1015061, 1015062, 1011061,
    ])
    expect(nextStygianSeason('2027-02-03')).toBeUndefined()
  })
  it('shows a season from the day its bosses are in, the season before ending then', () => {
    // (the game starts Frostblade Clash on 23 Dec: shown from 19 Dec)
    expect(currentStygianSeason('2026-12-19')?.id).toBe(5269014)
    expect(nextStygianSeason('2026-12-19')?.id).toBe(5269015)
    const at = (id: number) => stygianSeasons.find((s) => s.id === id)!
    expect([at(5269013).end, at(5269014).start, at(5269014).end]).toEqual([
      '2026-12-19',
      '2026-12-19',
      '2027-02-03',
    ])
  })
})

describe('a modelled boss set at another of its phases', () => {
  const at = (id: number, phase: StygianPhaseKey, level = 110) => ({
    enemyOverride: {
      ...stygianEnemy(id, phase, level),
      enemyDefRed_: 20,
      enemyDefIgn_: 0,
    },
    enemyPreset: stygianPresetKey(id, phase),
  })
  const modelled = stygianBosses.filter((b) => stygianFightModelled(b.id))

  it('goes to its main phase, its level and DEF kept', () => {
    // (juanlab: 12 with the Glacial Wolf's fight)
    expect(modelled).toHaveLength(12)
    for (const boss of modelled)
      for (const { key } of boss.phases)
        expect(atMainPhase(at(boss.id, key, 105))).toEqual(
          key === boss.main ? undefined : at(boss.id, boss.main, 105)
        )
  })
  it('stays where only the phase says how long the fight takes', () => {
    for (const boss of stygianBosses.filter((b) => !modelled.includes(b)))
      for (const { key } of boss.phases)
        expect(atMainPhase(at(boss.id, key))).toBeUndefined()
  })
  it('leaves an enemy set by hand as it is', () => {
    const edited = at(1013061, 'shielded')
    edited.enemyOverride.hydro_enemyRes_ = 129
    expect(atMainPhase(edited)).toBeUndefined()
    expect(atMainPhase({ enemyOverride: edited.enemyOverride })).toBeUndefined()
  })
})
