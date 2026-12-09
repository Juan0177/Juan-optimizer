import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initCharTC } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { buildUses, removeBuildWithUndo } from '../'

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.getWithInitWeapon('Bennett')
  const buildId = database.builds.new({
    characterKey: 'Bennett',
    name: 'Bennett ER',
  })
  const other = database.builds.new({ characterKey: 'Bennett', name: 'Other' })
  const tcId = database.buildTcs.new(
    initCharTC('Bennett', 'MistsplitterReforged')
  )
  const loadout = database.teamChars.new('Bennett')
  const onIt = database.teams.new({
    name: 'On it',
    loadoutData: [
      { teamCharId: loadout, buildType: 'real', buildId },
    ] as LoadoutDatum[],
  })
  const comparing = database.teams.new({
    name: 'Comparing',
    loadoutData: [
      {
        teamCharId: database.teamChars.new('Bennett'),
        buildType: 'equipped',
        compare: true,
        compareType: 'real',
        compareBuildId: buildId,
      },
    ] as LoadoutDatum[],
  })
  // (on a theorycraft build made from it: its way back)
  const fromIt = database.teams.new({
    name: 'From it',
    loadoutData: [
      {
        teamCharId: database.teamChars.new('Bennett'),
        buildType: 'real',
        buildId,
      },
    ] as LoadoutDatum[],
  })
  const fromItSlot = database.teams.get(fromIt)!.loadoutData[0]!.teamCharId
  database.teams.setLoadoutDatum(fromIt, fromItSlot, {
    buildType: 'tc',
    buildTcId: tcId,
  })
  return { database, buildId, other, onIt, comparing, fromIt, loadout }
}

describe('deleting a build', () => {
  it('names each team on it, and how', () => {
    const { database, buildId } = setup()
    expect(
      buildUses(database, { kind: 'build', id: buildId }).map((use) => [
        use.teamName,
        use.as,
      ])
    ).toEqual([
      ['On it', 'active'],
      ['Comparing', 'compare'],
      ['From it', 'previous'],
    ])
  })

  it('falls the teams back to Equipped, and Undo puts the build and the teams back', () => {
    const { database, buildId, onIt, comparing, fromIt } = setup()
    const slots = () =>
      [onIt, comparing, fromIt].map(
        (id) => database.teams.get(id)!.loadoutData[0]
      )
    const before = JSON.stringify(slots())
    const undo = removeBuildWithUndo(database, { kind: 'build', id: buildId })!
    expect(database.builds.get(buildId)).toBeUndefined()
    const [on, compare, from] = slots()
    expect(on!.buildType).toEqual('equipped')
    expect(compare!.compareType).toEqual('equipped')
    expect(from!.previousBuild).toEqual({ buildType: 'equipped', buildId: '' })
    undo()
    expect(database.builds.get(buildId)?.name).toEqual('Bennett ER')
    expect(JSON.stringify(slots())).toEqual(before)
  })

  it('leaves a team switched since, on what it was switched to', () => {
    const { database, buildId, other, onIt, loadout } = setup()
    const undo = removeBuildWithUndo(database, { kind: 'build', id: buildId })!
    database.teams.setLoadoutDatum(onIt, loadout, {
      buildType: 'real',
      buildId: other,
    })
    undo()
    expect(database.teams.get(onIt)!.loadoutData[0]).toMatchObject({
      buildType: 'real',
      buildId: other,
    })
  })
})
