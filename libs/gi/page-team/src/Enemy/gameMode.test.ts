import {
  stygianBosses,
  stygianEnemy,
  stygianPresetKey,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamEnemy } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import {
  calculatorGameMode,
  picturedGameMode,
  setGameMode,
  setGameModeEnergy,
  setGameModeLevel,
} from './gameMode'

const keys: CharacterKey[] = ['Anastasya', 'Danica', 'Alyosha', 'Odette']

describe('the game mode: Spiral Abyss or Stygian Onslaught (a player request)', () => {
  it('is the Abyss by default (9 enemy particles), Stygian with none', () => {
    const teamOpt = initTeamOpt()
    expect(calculatorGameMode(teamOpt.energyCalculator)).toBe('abyss')
    setGameMode(teamOpt, false, keys, 'stygian')
    expect(teamOpt.energyCalculator?.enemyParticles).toBe(0)
    expect(calculatorGameMode(teamOpt.energyCalculator)).toBe('stygian')
    // (made from the defaults: every member, the field time shared out)
    expect(Object.keys(teamOpt.energyCalculator!.members)).toEqual(keys)
    setGameMode(teamOpt, false, keys, 'abyss')
    expect(teamOpt.energyCalculator?.enemyParticles).toBe(9)
  })

  it('is named on a picture only when it is not the usual one', () => {
    const t = ((
      _: string,
      says: string | { defaultValue: string; count: number }
    ) =>
      typeof says === 'string'
        ? says
        : says.defaultValue.replace(
            '{{count}}',
            `${says.count}`
          )) as unknown as TFunction
    const teamOpt = initTeamOpt()
    expect(picturedGameMode(t, undefined)).toBeUndefined()
    setGameMode(teamOpt, true, keys, 'stygian')
    expect(picturedGameMode(t, teamOpt.energyCalculator)).toBeUndefined()
    expect(picturedGameMode(t, teamOpt.kqm?.energyCalculator)).toBe(
      'Stygian Onslaught (Enemy particles 0)'
    )
    setGameMode(teamOpt, true, keys, 'abyss')
    expect(picturedGameMode(t, teamOpt.kqm?.energyCalculator)).toBeUndefined()
  })

  it('changes only the tab’s own calculator, and keeps the rest of it', () => {
    const teamOpt = initTeamOpt()
    setGameMode(teamOpt, false, keys, 'abyss')
    teamOpt.energyCalculator!.clearTime = 120
    setGameMode(teamOpt, true, keys, 'stygian')
    expect(teamOpt.kqm?.energyCalculator?.enemyParticles).toBe(0)
    expect(teamOpt.energyCalculator?.enemyParticles).toBe(9)
    setGameMode(teamOpt, false, keys, 'stygian')
    expect(teamOpt.energyCalculator?.clearTime).toBe(120)
  })

  it('back in the Abyss keeps a number set by hand', () => {
    const teamOpt = initTeamOpt()
    setGameMode(teamOpt, false, keys, 'abyss')
    teamOpt.energyCalculator!.enemyParticles = 5
    setGameMode(teamOpt, false, keys, 'abyss')
    expect(teamOpt.energyCalculator?.enemyParticles).toBe(5)
  })

  it('a Stygian fight starts with no Energy (it can be changed after); back in the Abyss the enemy’s default again', () => {
    const enemy = {
      enemyOverride: {},
      fightSettings: { wardSeconds: 5 },
    } as unknown as TeamEnemy
    setGameModeEnergy(enemy, 'stygian')
    expect(enemy.fightSettings).toEqual({ wardSeconds: 5, fullEnergy: false })
    setGameModeEnergy(enemy, 'abyss')
    expect(enemy.fightSettings).toEqual({ wardSeconds: 5 })
    const bare = { enemyOverride: {} } as unknown as TeamEnemy
    setGameModeEnergy(bare, 'stygian')
    setGameModeEnergy(bare, 'abyss')
    expect(bare.fightSettings).toBeUndefined()
    // (Full picked by hand stays)
    const full = {
      enemyOverride: {},
      fightSettings: { fullEnergy: true },
    } as unknown as TeamEnemy
    setGameModeEnergy(full, 'abyss')
    expect(full.fightSettings).toEqual({ fullEnergy: true })
  })

  it('an enemy is level 110 in Stygian Onslaught and 100 in the Abyss', () => {
    const enemy = { enemyOverride: { enemyLevel: 95 } } as TeamEnemy
    setGameModeLevel(enemy, 'stygian')
    expect(enemy.enemyOverride.enemyLevel).toBe(110)
    setGameModeLevel(enemy, 'abyss')
    expect(enemy.enemyOverride.enemyLevel).toBe(100)
  })

  it('a Stygian boss keeps its difficulty’s level; the custom enemy behind it takes the mode’s', () => {
    const { id, main } = stygianBosses[0]
    const enemy: TeamEnemy = {
      enemyOverride: stygianEnemy(id, main, 105),
      enemyPreset: stygianPresetKey(id, main),
      customEnemy: { enemyOverride: { enemyLevel: 100, pyro_enemyRes_: 30 } },
    }
    setGameModeLevel(enemy, 'stygian')
    expect(enemy.enemyOverride.enemyLevel).toBe(105)
    expect(enemy.customEnemy?.enemyOverride).toEqual({
      enemyLevel: 110,
      pyro_enemyRes_: 30,
    })
    delete enemy.customEnemy
    setGameModeLevel(enemy, 'abyss')
    expect(enemy.enemyOverride.enemyLevel).toBe(105)
    expect(enemy.customEnemy).toEqual({ enemyOverride: { enemyLevel: 100 } })
  })
})
