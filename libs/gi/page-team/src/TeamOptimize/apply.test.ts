// @vitest-environment jsdom
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  ArtCharDatabase,
  initTeamOpt,
  initTeamOptAttack,
  type LoadoutDatum,
  randomDevArtifact,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BUILD_NAME_FORMAT,
  equipChanges,
  equipTeamResult,
  formatSavedBuildName,
  inferBuildNameFormat,
  restoreTeamBuilds,
  saveTeamResult,
  sharedWeaponCopies,
  undoTeamEquip,
} from './apply'

function setup() {
  const storage = new SandboxStorage({})
  const database = new ArtCharDatabase(1, storage)
  const bennett = database.teamChars.new('Bennett')
  const sucrose = database.teamChars.new('Sucrose')
  database.chars.getWithInitWeapon('Xiangling')
  const current = database.arts.new({
    ...randomDevArtifact('flower'),
    location: 'Bennett',
  })
  const borrowed = database.arts.new({
    ...randomDevArtifact('flower'),
    location: 'Xiangling',
  })
  const savedArt = database.arts.new(randomDevArtifact('flower'))
  const replacement = database.arts.new(randomDevArtifact('flower'))
  const savedBuild = database.builds.new({
    characterKey: 'Sucrose',
    artifactIds: { flower: savedArt },
  })
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: bennett, buildType: 'equipped' },
      { teamCharId: sucrose, buildType: 'real', buildId: savedBuild },
    ] as LoadoutDatum[],
  })
  const result = {
    builds: { Bennett: { flower: borrowed }, Sucrose: { flower: replacement } },
    weapons: {},
    optimized: ['Bennett', 'Sucrose'],
  } as TeamOptResult
  return {
    database,
    storage,
    teamId,
    current,
    borrowed,
    savedBuild,
    savedArt,
    replacement,
    result,
  }
}

describe('Team Optimize Equip recovery', () => {
  it('equips a member on a saved build too, and undo puts it back on that build', () => {
    const {
      database,
      storage,
      teamId,
      current,
      borrowed,
      savedBuild,
      savedArt,
      replacement,
      result,
    } = setup()
    expect(
      equipChanges(database, teamId, result).map((m) => m.characterKey)
    ).toEqual(['Bennett', 'Sucrose'])
    equipTeamResult(database, teamId, result)
    expect(database.arts.get(borrowed)?.location).toBe('Bennett')
    expect(database.arts.get(replacement)?.location).toBe('Sucrose')
    expect(database.builds.get(savedBuild)?.artifactIds.flower).toBe(savedArt)
    const sucroseLoadout = () =>
      database.teams.get(teamId)?.loadoutData[1]?.buildType
    expect(sucroseLoadout()).toBe('equipped')
    expect(equipChanges(database, teamId, result)).toEqual([])

    const reloaded = new ArtCharDatabase(1, storage)
    const unrelated = reloaded.arts.new({
      ...randomDevArtifact('plume'),
      location: 'Bennett',
    })
    expect(undoTeamEquip(reloaded, teamId)).toBe(true)
    expect(reloaded.arts.get(current)?.location).toBe('Bennett')
    expect(reloaded.arts.get(borrowed)?.location).toBe('Xiangling')
    expect(reloaded.arts.get(replacement)?.location).toBe('')
    expect(reloaded.arts.get(unrelated)?.location).toBe('Bennett')
    expect(reloaded.teams.get(teamId)?.loadoutData[1]).toMatchObject({
      buildType: 'real',
      buildId: savedBuild,
    })
    expect(reloaded.builds.get(savedBuild)?.artifactIds.flower).toBe(savedArt)
    expect(reloaded.teams.get(teamId)?.equipmentUndo).toBeUndefined()
  })

  it('offers Equip after Save as builds, whose builds equal the result', () => {
    const { database, teamId, result } = setup()
    saveTeamResult(database, teamId, result, 'Saved')
    expect(
      equipChanges(database, teamId, result).map((m) => m.characterKey)
    ).toEqual(['Bennett', 'Sucrose'])
  })

  it('restores the previous selection after reload and keeps the saved builds', () => {
    const { database, storage, teamId, result, savedBuild, borrowed } = setup()
    saveTeamResult(database, teamId, result, 'Saved')
    const created = database.teams.get(teamId)!.loadoutData[0]!.buildId
    const reloaded = new ArtCharDatabase(1, storage)
    saveTeamResult(reloaded, teamId, result, 'Repeated')
    expect(reloaded.teams.get(teamId)?.loadoutData[0]?.buildId).toBe(created)
    expect(restoreTeamBuilds(reloaded, teamId)).toBe(true)
    expect(reloaded.teams.get(teamId)?.loadoutData[0]?.buildType).toBe(
      'equipped'
    )
    expect(reloaded.teams.get(teamId)?.loadoutData[1]?.buildId).toBe(savedBuild)
    expect(reloaded.builds.get(created)?.artifactIds.flower).toBe(borrowed)
    expect(reloaded.arts.get(borrowed)?.location).toBe('Xiangling')
  })

  it('declines to overwrite gear changed since equipping', () => {
    const { database, teamId, borrowed, result } = setup()
    equipTeamResult(database, teamId, result)
    const edit = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Bennett',
    })
    expect(undoTeamEquip(database, teamId)).toBe(false)
    expect(database.arts.get(edit)?.location).toBe('Bennett')
    expect(database.arts.get(borrowed)?.location).toBe('')
  })

  it('expands and infers reusable saved build name formats with {team}', () => {
    expect(formatSavedBuildName(DEFAULT_BUILD_NAME_FORMAT, 'Rational')).toBe(
      'Rational (team optimized)'
    )
    expect(formatSavedBuildName('{team} - Abyss 12', 'Rational')).toBe(
      'Rational - Abyss 12'
    )
    expect(formatSavedBuildName('[SO] {team}', 'Rational')).toBe(
      '[SO] Rational'
    )
    expect(formatSavedBuildName('{team}', 'Rational')).toBe('Rational')
    expect(formatSavedBuildName('Custom Static Name', 'Rational')).toBe(
      'Custom Static Name'
    )
    expect(formatSavedBuildName('{team} - Boss', '')).toBe('- Boss')

    expect(inferBuildNameFormat('Rational - Abyss 12', 'Rational')).toBe(
      '{team} - Abyss 12'
    )
    expect(inferBuildNameFormat('[SO] Rational', 'Rational')).toBe(
      '[SO] {team}'
    )
    expect(inferBuildNameFormat('Rational', 'Rational')).toBe('{team}')
    expect(inferBuildNameFormat('Fixed Name', 'Rational')).toBe('Fixed Name')
  })

  it('keeps unchanged teamOpt referentially stable across saveTeamResult while validating real edits', () => {
    const { database, teamId, result } = setup()
    database.teams.set(teamId, (team) => {
      team.teamOpt = {
        ...initTeamOpt(),
        attacks: { Bennett: [initTeamOptAttack(['burst', 'dmg'], 1)] },
      }
    })
    const teamOptBefore = database.teams.get(teamId)!.teamOpt
    expect(teamOptBefore).toBeDefined()

    saveTeamResult(database, teamId, result, 'Saved')
    expect(database.teams.get(teamId)?.teamOpt).toBe(teamOptBefore)

    database.teams.set(teamId, (team) => {
      team.teamOpt = { ...team.teamOpt!, rotationTime: 24 }
    })
    const teamOptAfterEdit = database.teams.get(teamId)?.teamOpt
    expect(teamOptAfterEdit).not.toBe(teamOptBefore)
    expect(teamOptAfterEdit?.rotationTime).toBe(24)
  })
})

describe('Team Optimize Equip with shared weapons', () => {
  const setupShared = (holder: 'Xingqiu' | '') => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.getWithInitWeapon('Bennett')
    database.chars.getWithInitWeapon('Xingqiu')
    const own = {
      Bennett: database.chars.get('Bennett')!.equippedWeapon,
      Xingqiu: database.chars.get('Xingqiu')!.equippedWeapon,
    }
    const mistsplitter = database.weapons.new({
      key: 'MistsplitterReforged',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: '',
      lock: false,
    })
    if (holder) database.weapons.set(mistsplitter, { location: holder })
    const teamId = database.teams.new({
      loadoutData: [
        {
          teamCharId: database.teamChars.new('Bennett'),
          buildType: 'equipped',
        },
        {
          teamCharId: database.teamChars.new('Xingqiu'),
          buildType: 'equipped',
        },
      ] as LoadoutDatum[],
    })
    const result = {
      builds: { Bennett: {}, Xingqiu: {} },
      weapons: { Bennett: mistsplitter, Xingqiu: mistsplitter },
      optimized: ['Bennett', 'Xingqiu'],
    } as unknown as TeamOptResult
    return { database, teamId, result, mistsplitter, own }
  }
  it('leaves a shared weapon with the member holding it, the other keeps its own', () => {
    const { database, teamId, result, mistsplitter, own } =
      setupShared('Xingqiu')
    expect([...sharedWeaponCopies(database, teamId, result)]).toEqual([
      ['Bennett', 'Xingqiu'],
    ])
    equipTeamResult(database, teamId, result)
    expect(database.weapons.get(mistsplitter)?.location).toBe('Xingqiu')
    expect(database.chars.get('Bennett')!.equippedWeapon).toBe(own.Bennett)
  })
  it('gives a shared weapon no member holds to the first, the other keeps its own', () => {
    const { database, teamId, result, mistsplitter, own } = setupShared('')
    expect([...sharedWeaponCopies(database, teamId, result)]).toEqual([
      ['Xingqiu', 'Bennett'],
    ])
    expect(
      equipChanges(database, teamId, result).map((m) => m.weaponId)
    ).toEqual([mistsplitter])
    equipTeamResult(database, teamId, result)
    expect(database.weapons.get(mistsplitter)?.location).toBe('Bennett')
    expect(database.chars.get('Xingqiu')!.equippedWeapon).toBe(own.Xingqiu)
  })
})
