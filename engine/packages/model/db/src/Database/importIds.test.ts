import { SandboxStorage } from '@genshin-optimizer/common/database'
import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { ArtCharDatabase } from './ArtCharDatabase'
import type { LoadoutDatum } from './DataManagers/Team'
import { initialWeapon } from './DataManagers/WeaponDataManager'
import type { IGO } from './exim'
import { fileEntries, withIds } from './importIds'

type File = IGOOD & IGO

const newDatabase = () => new ArtCharDatabase(1, new SandboxStorage())
const fileOf = (database: ArtCharDatabase): File =>
  JSON.parse(JSON.stringify(database.exportGOOD()))
const add = (database: ArtCharDatabase, file: File) =>
  database.importGOOD(file, true, true, false)

/** The database as an older version made it: each kind's ids are 0, 1, 2... in every database */
function withCountedIds(database: ArtCharDatabase) {
  const file = fileOf(database)
  const ids = Object.values(file).flatMap((entries) =>
    fileEntries(entries).flatMap(({ id }, i) =>
      id.includes('_') ? [[id, `${id.split('_')[0]}_${i}`] as const] : []
    )
  )
  const older = newDatabase()
  add(older, withIds(file, new Map(ids)))
  return older
}

/** A player's database: a team of two, the first on a saved build of their only good gear */
function player(
  name: string,
  members: [CharacterKey, CharacterKey],
  weapon: WeaponKey,
  set: ArtifactSetKey
) {
  const database = newDatabase()
  const buildId = database.builds.new({
    name: `${name}'s build`,
    characterKey: members[0],
    weaponId: database.weapons.new(initialWeapon(weapon)),
    artifactIds: {
      ...objKeyMap(allArtifactSlotKeys, () => undefined),
      flower: database.arts.new(
        randomizeArtifact({ setKey: set, slotKey: 'flower', rarity: 5 })
      ),
    },
  })
  const loadoutData = members.map((key, i) => ({
    teamCharId: database.teamChars.new(key, { name: `${name}'s ${key}` }),
    ...(i ? {} : { buildType: 'real', buildId }),
  })) as LoadoutDatum[]
  database.teams.new({ name: `${name}'s team`, loadoutData })
  return withCountedIds(database)
}

/** What a player sees of their teams and saved builds */
function seen(database: ArtCharDatabase) {
  const build = (id: string | undefined) => {
    const found = database.builds.get(id)
    return (
      found && {
        name: found.name,
        weapon: database.weapons.get(found.weaponId)?.key,
        flower: database.arts.get(found.artifactIds.flower)?.setKey,
      }
    )
  }
  return {
    teams: database.teams.values.map(({ name, loadoutData }) => ({
      name,
      members: loadoutData.map((datum) => {
        const loadout = database.teamChars.get(datum?.teamCharId)
        const settings = database.optConfigs.get(loadout?.optConfigId)
        return (
          datum && {
            name: loadout?.name,
            build: build(datum.buildId),
            hasSettings: !!settings,
          }
        )
      }),
    })),
    builds: database.builds.keys.map(build),
  }
}
const both = (a: ReturnType<typeof seen>, b: ReturnType<typeof seen>) => ({
  teams: [...a.teams, ...b.teams],
  builds: [...a.builds, ...b.builds],
})

const mine = () =>
  player('Me', ['HuTao', 'Xingqiu'], 'StaffOfHoma', 'CrimsonWitchOfFlames')
const theirs = () =>
  player(
    'They',
    ['RaidenShogun', 'Bennett'],
    'EngulfingLightning',
    'EmblemOfSeveredFate'
  )

describe('importing the file of someone else, whose ids are those of mine', () => {
  it('has the same ids for other things', () => {
    const [me, them] = [mine(), theirs()]
    expect(me.teams.keys).toEqual(['team_0'])
    expect(them.teams.keys).toEqual(me.teams.keys)
    expect(them.teamChars.keys).toEqual(me.teamChars.keys)
    expect(them.arts.keys).toEqual(me.arts.keys)
  })

  it('leaves my teams, loadouts and builds as they are and adds theirs', () => {
    const [me, them] = [mine(), theirs()]
    const expected = both(seen(me), seen(them))
    const { teams, teamChars, builds } = add(me, fileOf(them))
    expect(seen(me)).toEqual(expected)
    expect(teams).toMatchObject({ import: 1, new: 1, changed: 0 })
    expect(teamChars).toMatchObject({ import: 2, new: 2, changed: 0 })
    expect(builds).toMatchObject({ import: 1, new: 1, changed: 0 })
  })

  it('does so step by step as well', async () => {
    const [me, them] = [mine(), theirs()]
    const expected = both(seen(me), seen(them))
    await me.importGOODAsync(fileOf(them), true, true, false)
    expect(seen(me)).toEqual(expected)
  })

  it('does not fill a build with a piece that has the id of one that is gone', () => {
    const [me, them] = [mine(), theirs()]
    me.arts.new(randomizeArtifact({ slotKey: 'plume' }))
    me.arts.remove('artifact_0')
    add(me, fileOf(them))
    expect(me.arts.values).toHaveLength(2)
    expect(seen(me).builds.map((build) => build?.flower)).toEqual([
      undefined,
      'EmblemOfSeveredFate',
    ])
  })
})

describe('importing a backup of this database', () => {
  it('adds nothing and counts all of it as unchanged', () => {
    const me = mine()
    const { dbMeta: _before, ...before } = fileOf(me)
    const result = add(me, fileOf(me))
    for (const kind of [result.teams, result.teamChars, result.builds])
      expect(kind).toMatchObject({
        unchanged: kind.import,
        new: 0,
        changed: 0,
      })
    for (const kind of [result.artifacts, result.weapons, result.characters]) {
      expect(kind.unchanged).toHaveLength(kind.import)
      expect(kind.new).toEqual([])
    }
    const { dbMeta: _after, ...after } = fileOf(me)
    expect(after).toEqual(before)
  })

  it('takes back a change to a team, its members and a build', () => {
    const me = mine()
    const backup = fileOf(me)
    const before = seen(me)
    me.teams.set('team_0', { description: 'changed since' })
    me.teamChars.set('teamchar_0', { name: 'Another name' })
    me.builds.set('build_0', { description: 'changed since' })
    const { teams, teamChars, builds } = add(me, backup)
    expect(seen(me)).toEqual(before)
    expect(me.teams.get('team_0')?.description).toBe('')
    expect(teams).toMatchObject({ changed: 1, new: 0, unchanged: 0 })
    expect(teamChars).toMatchObject({ changed: 1, new: 0, unchanged: 1 })
    expect(builds).toMatchObject({ changed: 1, new: 0, unchanged: 0 })
  })

  it('brings a deleted team back beside the one that took its id', () => {
    const me = mine()
    const backup = fileOf(me)
    const old = seen(me)
    const later = player(
      'Later',
      ['Neuvillette', 'Furina'],
      'TomeOfTheEternalFlow',
      'MarechausseeHunter'
    )
    const expected = both(seen(later), old)
    add(later, backup)
    expect(seen(later)).toEqual(expected)
  })
})

describe('ids of this version', () => {
  it('are of one thing in every database: a shared team is changed, the others stay', () => {
    const me = newDatabase()
    const shared = me.teams.new({ name: 'Shared' })
    const them = newDatabase()
    add(them, fileOf(me))
    them.teams.set(shared, { name: 'Shared, better' })
    them.teams.new({ name: 'Theirs' })
    me.teams.new({ name: 'Mine' })
    expect(add(me, fileOf(them)).teams).toMatchObject({ changed: 1, new: 1 })
    expect(me.teams.values.map(({ name }) => name).sort()).toEqual([
      'Mine',
      'Shared, better',
      'Theirs',
    ])
  })
})
