import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { IGOOD, IWeapon } from '@genshin-optimizer/gi/good'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import { initialWeapon } from './WeaponDataManager'

const goFile = (parts: Partial<IGOOD>) =>
  ({
    format: 'GOOD',
    version: 3,
    source: 'Genshin Optimizer',
    ...parts,
  }) as IGOOD & IGO
const withId = <T extends object>(piece: T, id: string): T => ({ ...piece, id })

let database: ArtCharDatabase
beforeEach(() => {
  database = new ArtCharDatabase(1, new SandboxStorage())
})

describe('import of pieces that are here', () => {
  it('artifacts here keep their ids, whatever those of the file', () => {
    const plume = randomizeArtifact({ slotKey: 'plume' })
    const goblet = randomizeArtifact({ slotKey: 'goblet' })
    const circlet = randomizeArtifact({ slotKey: 'circlet' })
    const ids = [plume, goblet, circlet].map((art) => database.arts.new(art))
    const { artifacts } = database.importGOOD(
      goFile({
        artifacts: [
          withId(plume, ids[0]),
          withId(circlet, ids[1]),
          withId(goblet, ids[2]),
        ],
      }),
      true,
      false,
      false
    )
    expect(artifacts.unchanged).toHaveLength(3)
    expect(artifacts.notInImport).toBe(0)
    expect(database.arts.entries.map(([id, a]) => [id, a.slotKey])).toEqual([
      [ids[0], 'plume'],
      [ids[2], 'circlet'],
      [ids[1], 'goblet'],
    ])
  })

  it('weapons here keep their ids, whatever those of the file', () => {
    const keys = ['AmenomaKageuchi', 'CalamityQueller', 'Deathmatch'] as const
    const ids = keys.map((key) => database.weapons.new(initialWeapon(key)))
    const { weapons } = database.importGOOD(
      goFile({
        weapons: [
          withId(initialWeapon('AmenomaKageuchi'), ids[0]),
          withId(initialWeapon('Deathmatch'), ids[1]),
          withId(initialWeapon('CalamityQueller'), ids[2]),
        ],
      }),
      true,
      false,
      false
    )
    expect(weapons.unchanged).toHaveLength(3)
    expect(weapons.notInImport).toBe(0)
    expect(ids.map((id) => database.weapons.get(id)?.key)).toEqual(keys)
    expect(database.weapons.keys).toHaveLength(3)
  })
})

describe('import of new pieces whose ids others have here', () => {
  it('artifacts: those here keep their ids, the new ones get their own', () => {
    const ids = (['plume', 'flower'] as const).map((slotKey) =>
      database.arts.new(randomizeArtifact({ slotKey }))
    )
    const { artifacts } = database.importGOOD(
      goFile({
        artifacts: [
          withId(randomizeArtifact({ slotKey: 'goblet' }), ids[0]),
          withId(randomizeArtifact({ slotKey: 'circlet' }), ids[1]),
        ],
      }),
      true,
      false,
      false
    )
    expect(artifacts.notInImport).toBe(2)
    expect(database.arts.values.map(({ slotKey }) => slotKey)).toEqual([
      'plume',
      'flower',
      'goblet',
      'circlet',
    ])
    expect(database.arts.keys.slice(0, 2)).toEqual(ids)
    expect(new Set(database.arts.keys).size).toBe(4)
  })

  it('weapons: those here keep their ids, the new ones get their own', () => {
    const ids = (['AmenomaKageuchi', 'BlackcliffSlasher'] as const).map((key) =>
      database.weapons.new(initialWeapon(key))
    )
    const { weapons } = database.importGOOD(
      goFile({
        weapons: [
          withId(initialWeapon('CalamityQueller'), ids[0]),
          withId(initialWeapon('Deathmatch'), ids[1]),
        ],
      }),
      true,
      false,
      false
    )
    expect(weapons.notInImport).toBe(2)
    expect(database.weapons.values.map(({ key }) => key)).toEqual([
      'AmenomaKageuchi',
      'BlackcliffSlasher',
      'CalamityQueller',
      'Deathmatch',
    ])
    expect(database.weapons.keys.slice(0, 2)).toEqual(ids)
  })
})

describe('import of a piece from before an upgrade', () => {
  const upgraded = initialWeapon('AmenomaKageuchi')
  const older = { ...upgraded, level: 20, ascension: 1 }
  let id: string
  let good: IGOOD & IGO
  beforeEach(() => {
    id = database.weapons.new(upgraded)
    good = goFile({ weapons: [withId(older as IWeapon, id)] })
  })

  it('leaves the upgrade where what is not in the file stays', () => {
    const { weapons } = database.importGOOD(good, true, true, false)
    expect(database.weapons.values).toMatchObject([{ id, level: 90 }])
    expect(weapons.unchanged).toMatchObject([{ level: 90 }])
    expect(weapons.changed).toEqual([])
  })

  it('takes it back where the file is all there is', () => {
    const { weapons } = database.importGOOD(good, false, true, false)
    expect(database.weapons.values).toMatchObject([{ id, level: 20 }])
    expect(weapons.changed).toMatchObject([{ level: 20 }])
    expect(weapons.remove).toEqual([])
  })
})

describe('import of the weapons that characters have', () => {
  const swords = (albedo: string, bennett: string) => [
    { ...initialWeapon('CinnabarSpindle'), location: albedo } as IWeapon,
    { ...initialWeapon('AquilaFavonia'), location: bennett } as IWeapon,
  ]
  const worn = (db: ArtCharDatabase) =>
    (['Albedo', 'Bennett'] as const).map(
      (key) => db.weapons.get(db.chars.get(key)?.equippedWeapon)?.key
    )
  beforeEach(() => {
    for (const weapon of swords('Albedo', 'Bennett'))
      database.weapons.new(weapon)
  })

  it.each([
    ['swapped', 'Bennett', 'Albedo', ['AquilaFavonia', 'CinnabarSpindle']],
    ['in the bag', '', '', ['CinnabarSpindle', 'AquilaFavonia']],
    ['one in the bag', '', 'Bennett', ['CinnabarSpindle', 'AquilaFavonia']],
  ])('%s in the file: the same after a reload, and no other weapon', (_, albedo, bennett, expected) => {
    database.importGOOD(
      goFile({
        source: 'Scanner',
        weapons: swords(albedo, bennett),
      }),
      true,
      true,
      false
    )
    expect(worn(database)).toEqual(expected)
    expect(worn(new ArtCharDatabase(1, database.storage))).toEqual(expected)
    expect(database.weapons.values).toHaveLength(2)
  })
})
