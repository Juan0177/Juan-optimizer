import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { initCharTC } from './BuildTcDataManager'
import type { LoadoutDatum } from './Team'

/** A team on a theorycraft build made from a saved one, with an Equip's undo and a Save's record */
function filled() {
  const storage = new SandboxStorage()
  const database = new ArtCharDatabase(1, storage)
  database.chars.getWithInitWeapon('Bennett')
  database.chars.getWithInitWeapon('Xingqiu')
  const buildId = database.builds.new({
    characterKey: 'Bennett',
    name: 'Bennett ER',
    srcTeamId: 'team_x',
    updatedAt: 1765200000000,
  })
  const backupId = database.builds.new({
    characterKey: 'Xingqiu',
    name: 'Before equipping',
  })
  const buildTcId = database.buildTcs.new({
    ...initCharTC('Bennett', 'MistsplitterReforged'),
    origin: 'kqm',
    srcTeamId: 'team_x',
  })
  const loadout = database.teamChars.new('Bennett')
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: loadout, buildType: 'real', buildId },
    ] as LoadoutDatum[],
  })
  database.teams.setLoadoutDatum(teamId, loadout, {
    buildType: 'tc',
    buildTcId,
  })
  const gear = {
    artifactIds: {
      flower: undefined,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    },
    weaponId: database.builds.get(buildId)!.weaponId,
  }
  database.teams.set(teamId, {
    equipmentUndo: {
      artifacts: {},
      weapons: {},
      builds: {},
      loadouts: {},
      backupBuildIds: [backupId],
    },
    savedOptimization: {
      [loadout]: {
        previousType: 'real',
        previousBuildId: buildId,
        savedBuildId: buildId,
        previousGear: gear,
        savedGear: gear,
      },
    },
  })
  return { storage, database, teamId, buildId, backupId, buildTcId, loadout }
}

function expectKept(
  database: ArtCharDatabase,
  { teamId, buildId, backupId, buildTcId }: ReturnType<typeof filled>
) {
  const team = database.teams.get(teamId)!
  expect(team.loadoutData[0]).toMatchObject({
    buildType: 'tc',
    buildTcId,
    previousBuild: { buildType: 'real', buildId },
  })
  expect(team.equipmentUndo?.backupBuildIds).toEqual([backupId])
  expect(Object.values(team.savedOptimization ?? {})[0]).toMatchObject({
    previousGear: { weaponId: expect.any(String) },
    savedGear: { weaponId: expect.any(String) },
  })
  expect(database.builds.get(buildId)).toMatchObject({
    srcTeamId: 'team_x',
    updatedAt: 1765200000000,
  })
  expect(database.buildTcs.get(buildTcId)).toMatchObject({
    origin: 'kqm',
    srcTeamId: 'team_x',
  })
}

describe('what the builds revamp saves', () => {
  it('is kept when the database loads again', () => {
    const made = filled()
    expectKept(new ArtCharDatabase(1, made.storage), made)
  })

  it('is kept through a database export and import', () => {
    const made = filled()
    const good = JSON.parse(JSON.stringify(made.database.exportGOOD()))
    const other = new ArtCharDatabase(1, new SandboxStorage())
    other.importGOOD(good, false, false, false)
    expectKept(other, made)
  })
})
