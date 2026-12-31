import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, randomDevArtifact } from '@genshin-optimizer/gi/db'
import {
  importedBuildOf,
  teamLinkOwnGear,
  teamLinkUseImported,
  teamLinkUseOwnGear,
} from '@genshin-optimizer/gi/team-link'
import { describe, expect, it } from 'vitest'

function exporter() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.getWithInitWeapon('RaidenShogun')
  const flower = database.arts.new({
    ...randomDevArtifact('flower'),
    location: '',
  })
  const buildId = database.builds.new({
    characterKey: 'RaidenShogun',
    name: 'Raiden ER build',
    artifactIds: { flower },
  })
  const loadout = database.teamChars.new('RaidenShogun')
  const teamId = database.teams.new({
    name: 'Raiden team',
    loadoutData: [
      { teamCharId: loadout, buildType: 'real', buildId },
    ] as LoadoutDatum[],
  })
  return { database, teamId, buildId }
}

function importer(data: object) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.getWithInitWeapon('RaidenShogun')
  const teamId = database.teams.import(JSON.parse(JSON.stringify(data)))
  const datum = () => database.teams.get(teamId)!.loadoutData[0]!
  return { database, teamId, datum }
}

describe('a team file imported', () => {
  it('puts each member on the build it was on, and back on it after My builds', () => {
    const { database, teamId, buildId } = exporter()
    // (every build of the character: the equipped one converted, then the saved one)
    const data = database.teams.export(teamId, [
      {
        convertEquipped: true,
        convertbuilds: [buildId],
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
    ])
    const imported = importer(data)
    const on = () =>
      imported.database.buildTcs.get(imported.datum().buildTcId)?.name
    expect(imported.datum().buildType).toEqual('tc')
    expect(on()).toEqual('Raiden ER build')
    expect(imported.database.teams.get(imported.teamId)!.importedFrom).toEqual(
      {}
    )
    expect(
      teamLinkOwnGear(imported.database, imported.teamId).switchable
    ).toEqual(['RaidenShogun'])

    teamLinkUseOwnGear(imported.database, imported.teamId)
    expect(imported.datum().buildType).toEqual('equipped')
    expect(teamLinkOwnGear(imported.database, imported.teamId).onOwn).toEqual([
      'RaidenShogun',
    ])

    teamLinkUseImported(imported.database, imported.teamId)
    expect(imported.datum().buildType).toEqual('tc')
    expect(on()).toEqual('Raiden ER build')
    expect(importedBuildOf(imported.database, imported.datum())).toEqual(
      imported.datum().buildTcId
    )
  })

  it('goes back to a saved build picked by hand, after Imported builds', () => {
    const { database, teamId, buildId } = exporter()
    const data = database.teams.export(teamId, [
      {
        convertEquipped: false,
        convertbuilds: [buildId],
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
    ])
    const imported = importer(data)
    const { teamCharId, buildTcId } = imported.datum()
    // (the player's own saved build, picked in the build switcher)
    const own = imported.database.builds.new({
      characterKey: 'RaidenShogun',
      name: 'My Raiden',
    })
    imported.database.teams.setLoadoutDatum(imported.teamId, teamCharId, {
      buildType: 'real',
      buildId: own,
    })
    expect(teamLinkOwnGear(imported.database, imported.teamId).onOwn).toEqual([
      'RaidenShogun',
    ])
    teamLinkUseImported(imported.database, imported.teamId)
    expect(imported.datum()).toMatchObject({ buildType: 'tc', buildTcId })
    teamLinkUseOwnGear(imported.database, imported.teamId)
    expect(imported.datum()).toMatchObject({ buildType: 'real', buildId: own })
  })

  it('takes only the build in use from a default export', () => {
    const { database, teamId, buildId } = exporter()
    const data = database.teams.export(teamId, [
      {
        convertEquipped: false,
        convertbuilds: [buildId],
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
    ]) as { loadoutData: { buildTcs: object[]; activeBuildTc?: number }[] }
    expect(data.loadoutData[0].buildTcs.length).toEqual(1)
    expect(data.loadoutData[0].activeBuildTc).toEqual(0)
    const imported = importer(data)
    expect(
      imported.database.buildTcs.entriesForCharacter('RaidenShogun').length
    ).toEqual(1)
    expect(imported.datum()).toMatchObject({ buildType: 'tc' })
  })

  it('leaves a file from before the marks on Equipped, as it did', () => {
    const { database, teamId, buildId } = exporter()
    const data = database.teams.export(teamId, [
      {
        convertEquipped: true,
        convertbuilds: [buildId],
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
    ]) as { loadoutData: { activeBuildTc?: number }[] }
    delete data.loadoutData[0].activeBuildTc
    const imported = importer(data)
    expect(imported.datum().buildType).toEqual('equipped')
    expect(
      imported.database.teams.get(imported.teamId)!.importedFrom
    ).toBeUndefined()
  })
})
