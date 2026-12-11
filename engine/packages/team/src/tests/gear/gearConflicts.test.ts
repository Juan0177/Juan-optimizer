import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initCharTC } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { memberGearConflicts, teamGearConflicts } from '../../gearConflicts'

function setup() {
  const db = new ArtCharDatabase(1, new SandboxStorage())
  for (const key of ['Bennett', 'Xingqiu', 'Xiangling'] as const)
    db.chars.getWithInitWeapon(key)
  const art = (slotKey: 'flower' | 'plume', location: '' | 'Bennett') =>
    db.arts.new({
      setKey: 'GladiatorsFinale',
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey: slotKey === 'flower' ? 'hp' : 'atk',
      location,
      lock: false,
      substats: [{ key: 'critRate_', value: 10 }],
    })
  const worn = art('flower', 'Bennett')
  const loose = art('plume', '')
  const bennettWeapon = db.chars.get('Bennett')!.equippedWeapon
  const empty = {
    flower: undefined,
    plume: undefined,
    sands: undefined,
    goblet: undefined,
    circlet: undefined,
  }
  const xqBuild = db.builds.new({
    characterKey: 'Xingqiu',
    artifactIds: { ...empty, flower: worn, plume: loose },
    weaponId: bennettWeapon,
  })
  const xlBuild = db.builds.new({
    characterKey: 'Xiangling',
    artifactIds: { ...empty, plume: loose },
  })
  const loadouts = {
    Bennett: db.teamChars.new('Bennett'),
    Xingqiu: db.teamChars.new('Xingqiu'),
    Xiangling: db.teamChars.new('Xiangling'),
  }
  const teamId = db.teams.new({
    loadoutData: [
      { teamCharId: loadouts.Bennett },
      { teamCharId: loadouts.Xingqiu, buildType: 'real', buildId: xqBuild },
      { teamCharId: loadouts.Xiangling, buildType: 'real', buildId: xlBuild },
    ] as LoadoutDatum[],
  })
  return { db, teamId, worn, loose, bennettWeapon, loadouts }
}

describe('gear two members’ builds use', () => {
  it('finds an equipped piece in a saved build, a piece in two saved builds and a shared weapon', () => {
    const { db, teamId, worn, loose, bennettWeapon } = setup()
    const conflicts = teamGearConflicts(db, teamId)
    expect(conflicts).toEqual(
      expect.arrayContaining([
        {
          kind: 'artifact',
          id: worn,
          slotKey: 'flower',
          members: ['Bennett', 'Xingqiu'],
        },
        {
          kind: 'artifact',
          id: loose,
          slotKey: 'plume',
          members: ['Xingqiu', 'Xiangling'],
        },
        { kind: 'weapon', id: bennettWeapon, members: ['Bennett', 'Xingqiu'] },
      ])
    )
    expect(conflicts.length).toEqual(3)
    expect(
      memberGearConflicts(conflicts, 'Xiangling').map((c) => c.id)
    ).toEqual([loose])
  })

  it('leaves out a member on a theorycraft build (it uses no real gear)', () => {
    const { db, teamId, loose, loadouts } = setup()
    const tcId = db.buildTcs.new(initCharTC('Xiangling', 'TheCatch'))
    db.teams.setLoadoutDatum(teamId, loadouts.Xiangling, {
      buildType: 'tc',
      buildTcId: tcId,
    })
    const conflicts = teamGearConflicts(db, teamId)
    expect(conflicts.some((c) => c.id === loose)).toBe(false)
    expect(memberGearConflicts(conflicts, 'Xiangling')).toEqual([])
  })

  it('finds nothing in a team on its equipped builds (each piece is on one character)', () => {
    const { db, teamId, loadouts } = setup()
    for (const loadout of [loadouts.Xingqiu, loadouts.Xiangling])
      db.teams.setLoadoutDatum(teamId, loadout, { buildType: 'equipped' })
    expect(teamGearConflicts(db, teamId)).toEqual([])
  })
})
