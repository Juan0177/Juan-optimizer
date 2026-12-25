import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSlotKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { changeArtifacts } from './gearActions'
import {
  removeCharacterWithUndo,
  removeLoadoutWithUndo,
} from './removeCharacter'
import { removeGearWithUndo } from './removeGear'
import { removeTeamWithUndo } from './removeTeam'

/** Everything a player has: what is kept, whatever the order it is kept in */
const contents = (database: ArtCharDatabase) =>
  JSON.parse(
    JSON.stringify(
      Object.fromEntries(
        (
          [
            'chars',
            'arts',
            'weapons',
            'builds',
            'buildTcs',
            'teamChars',
            'optConfigs',
            'teams',
          ] as const
        ).map((name) => [
          name,
          Object.fromEntries(
            (database[name].entries as [string, object][]).map(
              ([id, { ...value }]) => [id, value]
            )
          ),
        ])
      )
    )
  )

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  database.chars.set('Bennett', { key: 'Bennett', constellation: 6 })
  database.chars.set('Furina', { key: 'Furina', constellation: 2 })
  const artifact = (
    slotKey: ArtifactSlotKey,
    location: LocationCharacterKey | '' = '',
    lock = false
  ) =>
    database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey,
      rarity: 5,
      level: 20,
      mainStatKey: { flower: 'hp', plume: 'atk' }[slotKey as string] ?? 'atk_',
      substats: [{ key: 'critRate_', value: 3.9 }],
      location,
      lock,
    } as Parameters<typeof database.arts.new>[0])
  const flower = artifact('flower', 'Bennett')
  const plume = artifact('plume', 'Bennett')
  const spare = artifact('plume')
  const weapon = (location: LocationCharacterKey | '' = '', lock = false) =>
    database.weapons.new({
      key: 'SapwoodBlade',
      level: 90,
      ascension: 6,
      refinement: 5,
      location,
      lock,
    })
  const sword = weapon('Bennett')
  const spareSword = weapon()
  const buildId = database.builds.new({
    name: 'Buffer',
    characterKey: 'Bennett',
    weaponId: spareSword,
    artifactIds: {
      flower,
      plume: spare,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    },
  })
  const bennett = database.teamChars.new('Bennett', { buildIds: [buildId] })
  const furina = database.teamChars.new('Furina')
  const teamOf = (more: object = {}) =>
    database.teams.new({
      name: 'Team',
      lastEdit: 1_700_000_000_000,
      loadoutData: [
        { teamCharId: bennett, buildType: 'real', buildId },
        { teamCharId: furina },
      ] as LoadoutDatum[],
      ...more,
    })
  const teamId = teamOf({
    teamOpt: {
      ...initTeamOpt(),
      attacks: { Bennett: [{ path: ['skill', 'press'], count: 2 }] },
      rotationTime: 20,
    },
  })
  return {
    database,
    artifact,
    weapon,
    flower,
    plume,
    spare,
    sword,
    spareSword,
    buildId,
    bennett,
    furina,
    teamId,
    teamOf,
  }
}

describe('what is deleted comes back with Undo as it was', () => {
  it('artifacts: worn by who wore them, and in the builds they were in', () => {
    const { database, flower, plume, spare, artifact } = setup()
    const locked = artifact('sands', 'Bennett', true)
    const before = contents(database)
    const { count, undo } = removeGearWithUndo(database, {
      artifactIds: [flower, plume, spare, locked],
    })
    expect(count).toBe(3)
    expect(database.arts.keys).toEqual([locked])
    undo()
    expect(contents(database)).toEqual(before)
  })

  it('a weapon a build uses, and no plain one left behind; one in use or locked stays', () => {
    const { database, sword, spareSword, buildId, weapon } = setup()
    const locked = weapon('', true)
    const before = contents(database)
    const { count, undo } = removeGearWithUndo(database, {
      weaponIds: [sword, spareSword, locked],
    })
    expect(count).toBe(1)
    expect(database.weapons.get(spareSword)).toBeUndefined()
    expect(database.builds.get(buildId)!.weaponId).not.toBe(spareSword)
    undo()
    expect(contents(database)).toEqual(before)
  })

  it('many weapons, though the plain one a build took has the id of one of them', () => {
    const { database, spareSword, weapon } = setup()
    const spares = [weapon(), weapon(), spareSword]
    const before = contents(database)
    const { count, undo } = removeGearWithUndo(database, {
      weaponIds: spares,
    })
    expect(count).toBe(3)
    expect(spares.some((id) => database.weapons.get(id))).toBe(true)
    undo()
    expect(contents(database)).toEqual(before)
  })

  it('pieces whose ids others have by now, with ids of their own', () => {
    const { database, artifact, weapon, buildId } = setup()
    const [flower, sword] = [artifact('flower'), weapon()]
    database.builds.set(buildId, { weaponId: sword })
    const { undo } = removeGearWithUndo(database, {
      artifactIds: [flower],
      weaponIds: [sword],
    })
    expect(artifact('circlet')).toBe(flower)
    // (the plain one the build took, kept by the player)
    expect(database.builds.get(buildId)!.weaponId).toBe(sword)
    database.weapons.set(sword, { lock: true })
    const known = [...database.arts.keys, ...database.weapons.keys]
    undo()
    expect(database.arts.get(flower)!.slotKey).toBe('circlet')
    expect(database.weapons.get(sword)).toMatchObject({
      key: 'DullBlade',
      lock: true,
    })
    const [back] = database.arts.keys.filter((id) => !known.includes(id))
    expect(database.arts.get(back)!.slotKey).toBe('flower')
    const { weaponId } = database.builds.get(buildId)!
    expect(known).not.toContain(weaponId)
    expect(database.weapons.get(weaponId!)!.key).toBe('SapwoodBlade')
  })

  it('a loadout, in every team it was in', () => {
    const { database, bennett, furina, teamId, teamOf } = setup()
    const other = teamOf({ name: 'Another' })
    const before = contents(database)
    const undo = removeLoadoutWithUndo(database, bennett)
    // (the next member takes the first place)
    for (const id of [teamId, other])
      expect(
        database.teams.get(id)!.loadoutData.map((datum) => datum?.teamCharId)
      ).toEqual([furina, undefined, undefined, undefined])
    undo()
    expect(contents(database)).toEqual(before)
  })

  it('a loadout, but not into a team changed since then', () => {
    const { database, bennett, teamId } = setup()
    const undo = removeLoadoutWithUndo(database, bennett)
    database.teams.set(teamId, { loadoutData: [] })
    undo()
    expect(database.teamChars.get(bennett)).toBeTruthy()
    expect(database.teams.get(teamId)!.loadoutData[0]).toBeUndefined()
  })

  it('a character with its loadouts and what it wore', () => {
    const { database, bennett, flower } = setup()
    const before = contents(database)
    const undo = removeCharacterWithUndo(database, 'Bennett')
    expect(database.chars.get('Bennett')).toBeUndefined()
    expect(database.teamChars.get(bennett)).toBeUndefined()
    expect(database.arts.get(flower)!.location).toBe('')
    undo()
    expect(contents(database)).toEqual(before)
  })

  it('a character, but not the piece given to someone else since then', () => {
    const { database, flower, plume } = setup()
    const undo = removeCharacterWithUndo(database, 'Bennett')
    database.arts.set(flower, { location: 'Furina' })
    undo()
    expect(database.arts.get(flower)!.location).toBe('Furina')
    expect(database.arts.get(plume)!.location).toBe('Bennett')
  })

  it('a team with its versions and the loadouts nobody else uses', () => {
    const { database, teamId, teamOf, bennett, furina } = setup()
    const gone = teamOf({ name: 'Version', versionOf: teamId })
    const kept = teamOf({ name: 'Kept version', versionOf: teamId })
    const before = contents(database)
    const undo = removeTeamWithUndo(database, teamId, {
      versionIds: [gone],
      loadoutIds: [bennett, furina],
    })
    // (the version that stays has them)
    expect(database.teams.keys).toEqual([kept])
    expect(database.teamChars.keys).toEqual([bennett, furina])
    expect(database.teams.get(kept)!.versionOf).toBeUndefined()
    undo()
    expect(contents(database)).toEqual(before)

    const current = { total: 5, rotationTime: 20, members: ['Bennett'] }
    database.teamOptResults.setCurrent(teamId, current)
    const undoAll = removeTeamWithUndo(database, teamId, {
      versionIds: [gone, kept],
      loadoutIds: [bennett, furina],
    })
    expect([database.teams.keys, database.teamChars.keys]).toEqual([[], []])
    expect(database.teamOptResults.getCurrent(teamId)).toBeUndefined()
    undoAll()
    expect(contents(database)).toEqual(before)
    expect(database.teamOptResults.getCurrent(teamId)).toEqual(current)
  })
})

it('a change of many artifacts at once goes back to what each had', () => {
  const { database, flower, plume, spare } = setup()
  database.arts.set(plume, { lock: true })
  const before = contents(database)
  const ids = [flower, plume, spare]
  const undoLock = changeArtifacts(database, ids, { lock: true })
  expect(ids.every((id) => database.arts.get(id)!.lock)).toBe(true)
  undoLock()
  expect(contents(database)).toEqual(before)
  const undoLocation = changeArtifacts(database, ids, { location: '' })
  expect(ids.some((id) => database.arts.get(id)!.location)).toBe(false)
  undoLocation()
  expect(contents(database)).toEqual(before)
})
