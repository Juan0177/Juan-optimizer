import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, type TeamOptAttack } from '@genshin-optimizer/gi/db'
import { allStats } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

/** Pingmo's (7.4 beta) team buffs as the formulas give them, by receiver */
describe('Pingmo formulas', () => {
  const members = ['Pingmo', 'Xiao', 'Bennett'] as const
  const team = (constellation: number) => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 10, skill: 10, burst: 10 },
        constellation: key === 'Pingmo' ? constellation : 0,
      })
      database.weapons.new({
        key: key === 'Bennett' ? 'FavoniusSword' : 'FavoniusLance',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: key,
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: members.map(
        (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
      ),
    })
    return { database, teamId }
  }
  const st = (owner: CharacterKey, condition: string, value = 'on') => ({
    owner,
    path: [owner, condition],
    value,
  })
  const enlightened = [
    st('Pingmo', 'lockEnlightened'),
    st('Xiao', 'lockEnlightened'),
  ]
  const read = (
    { database, teamId }: ReturnType<typeof team>,
    characterKey: CharacterKey,
    attack: TeamOptAttack,
    stat: string
  ) =>
    attackHitData(database, teamId, 'F', {
      characterKey,
      attack,
    })!.target.get({ operation: 'read', path: ['total', stat] } as never)
      .value as number
  const atk = (t: ReturnType<typeof team>) =>
    read(t, 'Pingmo', { path: ['normal', '0'], hits: 1, hitMode: 'hit' }, 'atk')
  const skill = allStats.char.skillParam.Pingmo.skill

  it('Cleansing: Pingmo always, Enlightened members with Accord, everyone at C2', () => {
    const c0 = team(0)
    const onField = (who: CharacterKey, states = enlightened) =>
      read(
        c0,
        who,
        {
          path: ['normal', '0'],
          hits: 1,
          hitMode: 'hit',
          onField: who,
          states: [...states, st('Pingmo', 'cleansing')],
        },
        'normal_dmgInc'
      )
    const expected = skill[2][9] * Math.min(atk(c0), skill[6][0])
    expect(onField('Pingmo', [])).toBeCloseTo(expected, 6)
    expect(onField('Xiao')).toBeCloseTo(expected, 6)
    expect(onField('Xiao', [])).toBe(0)
    expect(onField('Bennett')).toBe(0)
    // off the field: the Skill / Burst share; C2 reaches Bennett and multiplies by 1.6
    const c2 = team(2)
    const bennettSkill = read(
      c2,
      'Bennett',
      {
        path: ['skill', 'press'],
        hits: 1,
        hitMode: 'hit',
        onField: 'Xiao',
        states: [...enlightened, st('Pingmo', 'cleansing')],
      },
      'skill_dmgInc'
    )
    expect(bennettSkill).toBeCloseTo(
      skill[3][9] * Math.min(atk(c2), skill[6][0]) * 1.6,
      6
    )
  })

  it('Preserved Panorama: 1.6% Elemental DMG per 100 of her ATK to the party; Grand Accord +30% ATK to Enlightened members (C2: to all)', () => {
    const t = team(0)
    const attack: TeamOptAttack = {
      path: ['normal', '0'],
      hits: 1,
      hitMode: 'hit',
      states: [
        ...enlightened,
        st('Pingmo', 'a4Panorama'),
        st('Pingmo', 'grandAccord'),
      ],
    }
    const pingmoAtk = read(t, 'Pingmo', attack, 'atk')
    expect(read(t, 'Bennett', attack, 'hydro_dmg_')).toBeCloseTo(
      Math.min(0.4, (pingmoAtk / 100) * 0.016),
      6
    )
    expect(read(t, 'Xiao', attack, 'atk_')).toBeCloseTo(0.3, 6)
    expect(read(t, 'Bennett', attack, 'atk_')).toBe(0)
    expect(read(team(2), 'Bennett', attack, 'atk_')).toBeCloseTo(0.3, 6)
    // (all seven elements, not Physical)
    expect(read(t, 'Bennett', attack, 'physical_dmg_')).toBe(0)
  })

  it('Cleansing uses her ATK up to 2,500, 3,000 at C1', () => {
    const cleansingInc = (constellation: number) => {
      const { database, teamId } = team(constellation)
      return attackHitData(database, teamId, 'F', {
        characterKey: 'Pingmo',
        attack: {
          path: ['normal', '0'],
          hits: 1,
          hitMode: 'hit',
          onField: 'Pingmo',
          states: [st('Pingmo', 'cleansing')],
        },
        bonusStats: { Pingmo: { atk: 5000 } },
      })!.target.get({
        operation: 'read',
        path: ['total', 'normal_dmgInc'],
      } as never).value as number
    }
    expect(cleansingInc(0)).toBeCloseTo(skill[2][9] * 2500, 6)
    expect(cleansingInc(1)).toBeCloseTo(skill[2][9] * 3000, 6)
  })

  it('C6: +100% CRIT DMG to whoever gains Cleansing, so the party only with Accord', () => {
    const t = team(6)
    const critDMG = (who: CharacterKey, states: ReturnType<typeof st>[]) =>
      read(
        t,
        who,
        {
          path: ['normal', '0'],
          hits: 1,
          hitMode: 'hit',
          states: [...states, st('Pingmo', 'c6Cleansing')],
        },
        'critDMG_'
      )
    expect(
      critDMG('Bennett', enlightened) - critDMG('Bennett', [])
    ).toBeCloseTo(1, 6)
    expect(critDMG('Pingmo', []) - 0.5 - 0.384).toBeCloseTo(1, 6)
  })
})
