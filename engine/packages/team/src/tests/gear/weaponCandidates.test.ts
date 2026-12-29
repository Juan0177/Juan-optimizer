import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import { teamOptWeaponCandidates } from '../../weapons'

describe("a member's weapon candidates", () => {
  it('take who holds a weapon in the run, not in the database', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of ['Xingqiu', 'Bennett'] as const)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      })
    const sword = (key: string, location: string) =>
      database.weapons.new({
        key: key as never,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: location as never,
        lock: false,
      })
    const own = sword('SacrificialSword', 'Xingqiu')
    const favonius = sword('FavoniusSword', 'Bennett')
    const spare = sword('TheFlute', '')
    const teamId = database.teams.new({
      loadoutData: ['Xingqiu', 'Bennett'].map((k) => ({
        teamCharId: database.teamChars.new(k as never),
      })) as LoadoutDatum[],
    })
    const xingqiu = teamOptMembers(database, teamId).find(
      (m) => m.characterKey === 'Xingqiu'
    )!
    // (his own weapon left out for him: a teammate's would give it to the teammate in exchange)
    const teamOpt = {
      ...initTeamOpt(),
      excludedWeaponMembers: { [own]: ['Xingqiu' as const] },
    }
    const candidates = (weaponIds?: Record<string, string>) =>
      teamOptWeaponCandidates(
        database,
        xingqiu,
        own,
        teamOpt,
        new Set(['Xingqiu', 'Bennett']),
        new Set(),
        weaponIds
      ).map((w) => w.id)
    expect(candidates()).not.toContain(favonius)
    // Bennett has taken The Flute in the run: his Favonius is free
    expect(candidates({ Xingqiu: own, Bennett: spare })).toContain(favonius)
    // and The Flute is his now: not one to take from him for Xingqiu's left-out weapon
    expect(candidates({ Xingqiu: own, Bennett: spare })).not.toContain(spare)
  })

  it('have a 3★ weapon from level 70 on, not a 2★ one or one below', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.set('Sucrose', {
      key: 'Sucrose',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    const catalyst = (
      key: WeaponKey,
      level: number,
      ascension: 3 | 4 | 6,
      location: 'Sucrose' | '' = ''
    ) =>
      database.weapons.new({
        key,
        level,
        ascension,
        refinement: 5,
        location,
        lock: false,
      })
    const own = catalyst('SacrificialFragments', 90, 6, 'Sucrose')
    const tales = catalyst('ThrillingTalesOfDragonSlayers', 70, 4)
    const low = catalyst('MagicGuide', 60, 3)
    const twoStar = catalyst('PocketGrimoire', 70, 4)
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new('Sucrose') },
      ] as LoadoutDatum[],
    })
    const [sucrose] = teamOptMembers(database, teamId)
    const candidates = (settings: Partial<TeamOpt> = {}) =>
      teamOptWeaponCandidates(
        database,
        sucrose,
        own,
        { ...initTeamOpt(), ...settings },
        new Set(['Sucrose']),
        new Set()
      ).map((w) => w.id)
    expect(candidates()).toEqual([own, tales])
    expect(candidates({ excludedWeapons: [tales] })).toEqual([own])
    expect(candidates({ includedWeapons: [low, twoStar] })).toEqual([
      own,
      tales,
      low,
      twoStar,
    ])
  })
})
