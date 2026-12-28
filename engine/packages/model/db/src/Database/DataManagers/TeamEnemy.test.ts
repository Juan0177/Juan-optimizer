import { DBLocalStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { TeamEnemy } from './TeamEnemy'
import {
  keepCustomEnemy,
  restoreCustomEnemy,
  validateFightSettings,
  validateTeamEnemy,
} from './TeamEnemy'

/** A boss picked the way the enemy editor picks one */
function pickBoss(enemy: TeamEnemy, level: number, preset: string) {
  keepCustomEnemy(enemy)
  Object.assign(enemy.enemyOverride, {
    enemyLevel: level,
    pyro_enemyRes_: 70,
  })
  enemy.enemyPreset = preset
  delete enemy.freezeImmune
}

describe('the custom enemy while a boss is set', () => {
  test('Custom again brings back its level, RES, HP and freeze choice', () => {
    const enemy: TeamEnemy = {
      enemyOverride: { enemyLevel: 95, pyro_enemyRes_: 30, cryo_enemyRes_: 10 },
      enemyHp: 5_000_000,
      freezeImmune: true,
    }
    pickBoss(enemy, 105, 'stygian:1013061:main')
    // (a second boss: the custom enemy kept is still the one before the first)
    pickBoss(enemy, 110, 'stygian:1012061:main')
    restoreCustomEnemy(enemy)
    expect(enemy.enemyPreset).toBeUndefined()
    expect(enemy.customEnemy).toBeUndefined()
    expect(enemy.enemyOverride.enemyLevel).toBe(95)
    expect(enemy.enemyOverride.pyro_enemyRes_).toBe(30)
    expect(enemy.enemyHp).toBe(5_000_000)
    expect(enemy.freezeImmune).toBe(true)
  })

  test('with none kept (set up with a boss): a default enemy', () => {
    const enemy: TeamEnemy = {
      enemyOverride: { enemyLevel: 110, pyro_enemyRes_: 70 },
      enemyPreset: 'stygian:1013061:main',
      enemyHp: 1_000_000,
    }
    restoreCustomEnemy(enemy)
    expect(enemy.enemyOverride.enemyLevel).toBe(100)
    expect(enemy.enemyOverride.pyro_enemyRes_).toBe(10)
    expect(enemy.enemyHp).toBeUndefined()
    expect(enemy.freezeImmune).toBeUndefined()
  })

  test('kept through saving: the KQM tab’s enemy and the team’s', () => {
    const kept = validateTeamEnemy({
      enemyOverride: { enemyLevel: 110 },
      enemyPreset: 'stygian:1013061:main',
      customEnemy: {
        enemyOverride: { enemyLevel: 90, hydro_enemyRes_: 25 },
        enemyHp: 2e6,
        bogus: 1,
      },
    })
    expect(kept?.customEnemy).toEqual({
      enemyOverride: expect.objectContaining({
        enemyLevel: 90,
        hydro_enemyRes_: 25,
      }),
      enemyHp: 2e6,
    })

    const database = new ArtCharDatabase(1, new DBLocalStorage(localStorage))
    const teamId = database.teams.new({})
    database.teams.set(teamId, (team) => {
      pickBoss(team, 105, 'stygian:1013061:main')
    })
    expect(
      database.teams.get(teamId)?.customEnemy?.enemyOverride.enemyLevel
    ).toBe(100)
    database.teams.set(teamId, restoreCustomEnemy)
    const team = database.teams.get(teamId)
    expect(team?.enemyPreset).toBeUndefined()
    expect(team?.customEnemy).toBeUndefined()
    expect(team?.enemyOverride.pyro_enemyRes_).toBe(10)
  })
})

describe('how a boss’s mechanics are played, as set', () => {
  it('keeps each choice in its range and drops the rest', () => {
    expect(
      validateFightSettings({
        summonDefeated: false,
        blastShield: 'geoElectro',
        hitsTaken: 4,
      })
    ).toEqual({
      summonDefeated: false,
      blastShield: 'geoElectro',
      hitsTaken: 4,
    })
    expect(validateFightSettings({ hitsTaken: 0 })).toEqual({ hitsTaken: 0 })
    expect(
      validateFightSettings({
        summonDefeated: 'yes',
        blastShield: 'pyro',
        hitsTaken: 21,
      })
    ).toBeUndefined()
  })
})

describe('starting HP in the fight settings', () => {
  it('keeps members’ starting HP between 1% and 99.9% (full is left out) and drops the rest', () => {
    expect(
      validateFightSettings({
        startHp: {
          HuTao: 40.04,
          Xingqiu: 100,
          Yelan: 0,
          NotACharacter: 50,
          Zhongli: 'low',
          Furina: 1,
        },
      })
    ).toEqual({ startHp: { HuTao: 40, Furina: 1 } })
    expect(validateFightSettings({ startHp: { Xingqiu: 100 } })).toBe(undefined)
  })
})
