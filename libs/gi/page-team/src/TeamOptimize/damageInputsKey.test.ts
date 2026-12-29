import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { damageInputsKey, teamOptRunKey } from './useTeamOpt'

/** A database with one member, Mitya, and the team's switches */
function database() {
  const char = {
    key: 'Mitya',
    level: 90,
    ascension: 6,
    constellation: 0,
    talent: { auto: 1, skill: 9, burst: 9 },
  }
  const member = {
    key: 'Mitya',
    conditional: {},
    bonusStats: {},
    hitMode: 'avgHit',
  }
  const team = {
    name: 'Team',
    enemyPreset: '',
    enemyOverride: {},
    fightSettings: { fullEnergy: true, startHp: { Mitya: 100 } },
    freezeImmune: false,
    innateAura: 'hydro',
    loadoutData: [{ teamCharId: 'tc_1' }],
    conditional: {},
  }
  const db = {
    teams: { get: () => team },
    teamChars: { get: (id?: string) => (id === 'tc_1' ? member : undefined) },
    chars: { get: () => char },
  } as unknown as ArtCharDatabase
  return { db, char, member, team }
}

describe('damageInputsKey: what a result’s damage reads outside its settings (Recalculate is offered once it changed)', () => {
  it('changes with a member’s talents, constellation, switches and bonus stats, and the team’s switches', () => {
    const { db, char, member, team } = database()
    const first = damageInputsKey(db, 'team_1')
    char.talent = { ...char.talent, skill: 10 }
    const talents = damageInputsKey(db, 'team_1')
    expect(talents).not.toBe(first)
    char.constellation = 1
    const cons = damageInputsKey(db, 'team_1')
    expect(cons).not.toBe(talents)
    member.conditional = { Mitya: { c1: 'on' } }
    const switches = damageInputsKey(db, 'team_1')
    expect(switches).not.toBe(cons)
    member.bonusStats = { atk: 100 }
    const bonus = damageInputsKey(db, 'team_1')
    expect(bonus).not.toBe(switches)
    team.conditional = { resonance: { on: 'on' } }
    expect(damageInputsKey(db, 'team_1')).not.toBe(bonus)
  })

  it('reads a theorycraft build’s own levels, and the character’s once it has none', () => {
    const { db, char, team } = database()
    const character = structuredClone(char)
    const build: { character?: typeof char } = { character }
    Object.assign(db, { buildTcs: { get: () => build } })
    const plain = damageInputsKey(db, 'team_1')
    Object.assign(team.loadoutData[0], { buildType: 'tc', buildTcId: 'b_1' })
    expect(damageInputsKey(db, 'team_1')).toBe(plain)
    character.talent = { ...character.talent, skill: 10 }
    const own = damageInputsKey(db, 'team_1')
    expect(own).not.toBe(plain)
    char.constellation = 2
    expect(damageInputsKey(db, 'team_1')).toBe(own)
    build.character = undefined
    expect(damageInputsKey(db, 'team_1')).not.toBe(own)
  })

  it('invalidates gear rules when starting HP, freeze immunity or innate aura changes', () => {
    const { db, team } = database()
    const key = () => damageInputsKey(db, 'team_1')
    const initial = key()
    team.fightSettings.startHp.Mitya = 50
    const hp = key()
    team.freezeImmune = true
    const immune = key()
    team.innateAura = 'cryo'
    const aura = key()
    team.fightSettings.fullEnergy = false
    const empty = key()
    team.enemyPreset = 'test'
    const preset = key()
    team.enemyOverride = { level: 100 }
    expect(
      new Set([initial, hp, immune, aura, empty, preset, key()]).size
    ).toBe(7)
  })

  it('stays the same for what the damage doesn’t read (the team’s name)', () => {
    const { db, team } = database()
    const first = damageInputsKey(db, 'team_1')
    team.name = 'Renamed'
    expect(damageInputsKey(db, 'team_1')).toBe(first)
  })
})

describe('teamOptRunKey', () => {
  const settings = (favoniusCrit?: Record<string, number>, burstEvery = 1) => {
    const energyCalculator = defaultEnergyCalculator(['Faruzan', 'Vesna'], 19)
    energyCalculator.members.Vesna!.burstEvery = burstEvery
    return {
      ...initTeamOpt(),
      energyCalculator: {
        ...energyCalculator,
        ...(favoniusCrit && { favoniusCrit }),
      },
    }
  }

  it('ignores the Favonius CRIT chances, which follow the builds (equipping a result saves them again)', () => {
    const run = teamOptRunKey(settings({ hit_1: 0.43 }))
    expect(teamOptRunKey(settings({ hit_1: 0.51 }))).toBe(run)
    expect(teamOptRunKey(settings())).toBe(run)
  })

  it('ignores a member’s Shimenawa triggers too, filled in again for whatever it wears', () => {
    const run = teamOptRunKey(settings())
    const triggers = (shimenawaProcs: number) => {
      const s = settings()
      s.energyCalculator.members.Vesna!.shimenawaProcs = shimenawaProcs
      return teamOptRunKey(s)
    }
    expect(triggers(0)).toBe(run)
    expect(triggers(2)).toBe(run)
    const timed = (drained: boolean) => {
      const s = settings()
      s.energyCalculator.timeline = {
        rotation: {
          members: ['Vesna'],
          frames: 1200,
          repeat: true,
          active: [{ frame: 0, character: 'Vesna' }],
          events: drained
            ? [
                {
                  kind: 'setDrain',
                  frame: 10,
                  amount: 15,
                  character: 'Vesna',
                  set: 'ShimenawasReminiscence',
                },
              ]
            : [],
        },
      }
      return teamOptRunKey(s)
    }
    expect(timed(true)).toBe(timed(false))
    expect(timed(true)).not.toBe(run)
  })

  it('still changes with the rest of the ER calculator', () => {
    expect(teamOptRunKey(settings({ hit_1: 0.43 }, 2))).not.toBe(
      teamOptRunKey(settings({ hit_1: 0.43 }))
    )
  })
})
