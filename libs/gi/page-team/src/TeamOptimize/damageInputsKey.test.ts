import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { damageInputsKey } from './useTeamOpt'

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

  it('stays the same for what the damage doesn’t read (the team’s name)', () => {
    const { db, team } = database()
    const first = damageInputsKey(db, 'team_1')
    team.name = 'Renamed'
    expect(damageInputsKey(db, 'team_1')).toBe(first)
  })
})
