import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { LocationKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { IArtifact, IGOOD, IWeapon } from '@genshin-optimizer/gi/good'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { beforeEach, describe, expect, it } from 'vitest'
import { ArtCharDatabase } from './ArtCharDatabase'
import { initialCharacter } from './DataManagers/CharacterDataManager'
import { initialWeapon } from './DataManagers/WeaponDataManager'
import type { IGO } from './exim'

const sword = (
  key: WeaponKey,
  location: LocationKey = '',
  other: Partial<IWeapon> = {}
): IWeapon => ({
  ...initialWeapon(key),
  level: 90,
  ascension: 6,
  location,
  ...other,
})
const flower = (
  setKey: IArtifact['setKey'],
  location: LocationKey = ''
): IArtifact => ({
  ...randomizeArtifact({ setKey, slotKey: 'flower', rarity: 5, level: 20 }),
  location,
})
const file = (parts: Partial<IGOOD & IGO>) =>
  ({ format: 'GOOD', version: 3, source: 'Scanner', ...parts }) as IGOOD & IGO

let database: ArtCharDatabase
const weaponOf = (key: 'Albedo' | 'Bennett') =>
  database.weapons.get(database.chars.get(key)!.equippedWeapon)
const flowerOf = (key: 'Albedo' | 'Bennett') =>
  database.arts.get(database.chars.get(key)!.equippedArtifacts.flower)

beforeEach(() => {
  database = new ArtCharDatabase(1, new SandboxStorage())
  database.chars.set('Albedo', initialCharacter('Albedo'))
})

describe('an import that keeps what is equipped here', () => {
  const gladiator = flower('GladiatorsFinale')
  const noblesse = flower('NoblesseOblige')
  const good = () =>
    file({
      weapons: [sword('FavoniusSword', 'Albedo'), sword('SacrificialSword')],
      artifacts: [{ ...gladiator, location: 'Albedo' }, noblesse],
    })
  beforeEach(() => {
    database.weapons.new(sword('FavoniusSword'))
    database.weapons.new(sword('SacrificialSword', 'Albedo'))
    database.arts.new(gladiator)
    database.arts.new({ ...noblesse, location: 'Albedo' })
  })

  it('leaves gear on whoever wears it here, whatever the file says', () => {
    const result = database.importGOOD(good(), false, true, false, true)
    expect(weaponOf('Albedo')?.key).toBe('SacrificialSword')
    expect(flowerOf('Albedo')?.setKey).toBe('NoblesseOblige')
    expect(database.weapons.values).toHaveLength(2)
    expect(result.weapons.unchanged.map((w) => [w.key, w.location])).toEqual([
      ['FavoniusSword', ''],
      ['SacrificialSword', 'Albedo'],
    ])
  })

  it('without it, equips as the file says', () => {
    database.importGOOD(good(), false, true, false)
    expect(weaponOf('Albedo')?.key).toBe('FavoniusSword')
    expect(flowerOf('Albedo')?.setKey).toBe('GladiatorsFinale')
  })

  it('does the same in the import that reports its progress', async () => {
    await database.importGOODAsync(good(), false, true, false, {
      keepEquipped: true,
    })
    expect(weaponOf('Albedo')?.key).toBe('SacrificialSword')
    expect(flowerOf('Albedo')?.setKey).toBe('NoblesseOblige')
  })

  it('takes in an upgrade on its wearer, and new gear unequipped', () => {
    const result = database.importGOOD(
      file({
        weapons: [
          sword('FavoniusSword'),
          sword('SacrificialSword', '', { refinement: 5 }),
          sword('Azurelight', 'Albedo'),
        ],
        artifacts: [{ ...flower('CrimsonWitchOfFlames'), location: 'Albedo' }],
      }),
      true,
      true,
      false,
      true
    )
    expect(weaponOf('Albedo')).toMatchObject({
      key: 'SacrificialSword',
      refinement: 5,
    })
    expect(result.weapons.upgraded).toMatchObject([{ location: 'Albedo' }])
    expect(
      database.weapons.values.find((w) => w.key === 'Azurelight')?.location
    ).toBe('')
    expect(flowerOf('Albedo')?.setKey).toBe('NoblesseOblige')
  })

  it('gives a character who is new here the gear the file says, but none that is worn here', () => {
    database.importGOOD(
      file({
        characters: [initialCharacter('Bennett')],
        weapons: [
          sword('FavoniusSword', 'Bennett'),
          sword('SacrificialSword', 'Albedo'),
        ],
        artifacts: [gladiator, { ...noblesse, location: 'Bennett' }],
      }),
      false,
      true,
      false,
      true
    )
    expect(weaponOf('Bennett')?.key).toBe('FavoniusSword')
    expect(flowerOf('Bennett')).toBeUndefined()
    expect(flowerOf('Albedo')?.setKey).toBe('NoblesseOblige')
  })

  it('equips an empty database as the file says', () => {
    database = new ArtCharDatabase(2, new SandboxStorage())
    database.importGOOD(good(), false, true, false, true)
    expect(weaponOf('Albedo')?.key).toBe('FavoniusSword')
    expect(flowerOf('Albedo')?.setKey).toBe('GladiatorsFinale')
  })

  it('adds everything as new without duplicates looked for, unequipped', () => {
    database.importGOOD(good(), true, true, true, true)
    expect(weaponOf('Albedo')?.key).toBe('SacrificialSword')
    expect(flowerOf('Albedo')?.setKey).toBe('NoblesseOblige')
    expect(database.weapons.values).toHaveLength(4)
    expect(database.weapons.values.filter((w) => w.location)).toHaveLength(1)
    expect(database.arts.values.filter((a) => a.location)).toHaveLength(1)
  })
})

it.each([
  ['a file that does not say who wears what', false],
  ['an import that keeps what is equipped here', true],
])('of two alike, %s leaves the one worn', (_, keepEquipped) => {
  database.weapons.new(sword('FavoniusSword'))
  const worn = database.weapons.new(sword('FavoniusSword', 'Albedo'))
  const piece = flower('GladiatorsFinale')
  database.arts.new(piece)
  const wornPiece = database.arts.new({ ...piece, location: 'Albedo' })
  const result = database.importGOOD(
    file({ weapons: [sword('FavoniusSword')], artifacts: [piece] }),
    false,
    true,
    false,
    keepEquipped
  )
  expect(database.weapons.values.map((w) => w.id)).toEqual([worn])
  expect(database.arts.values.map((a) => a.id)).toEqual([wornPiece])
  expect(result.weapons.remove).toHaveLength(1)
  expect(weaponOf('Albedo')?.id).toBe(worn)
})

it('of two pieces alike, a file that names no wearers leaves the one worn', () => {
  const alike = flower('CrimsonWitchOfFlames')
  database.arts.new(alike)
  const worn = database.arts.new({ ...alike, location: 'Albedo' })
  database.weapons.new(sword('FavoniusSword'))
  const sworn = database.weapons.new(sword('FavoniusSword', 'Bennett'))
  const result = database.importGOOD(
    file({ artifacts: [alike], weapons: [sword('FavoniusSword')] }),
    false,
    true,
    false
  )!
  expect(result.artifacts.remove).toHaveLength(1)
  expect(database.arts.values).toHaveLength(1)
  expect(database.chars.get('Albedo')!.equippedArtifacts.flower).toBe(worn)
  expect(database.chars.get('Bennett')!.equippedWeapon).toBe(sworn)
  expect(
    database.weapons.values.filter(({ key }) => key === 'FavoniusSword')
  ).toHaveLength(1)
})

it('lists what is here but not in the file, kept', () => {
  database.chars.set('Bennett', initialCharacter('Bennett'))
  database.weapons.new(sword('FavoniusSword'))
  database.weapons.new(sword('SacrificialSword', 'Albedo'))
  database.arts.new(flower('CrimsonWitchOfFlames'))
  const { characters, weapons, artifacts } = database.importGOOD(
    file({
      characters: [initialCharacter('Albedo')],
      weapons: [sword('FavoniusSword')],
    }),
    true,
    true,
    false
  )
  expect(characters.kept.map((c) => c.key)).toEqual(['Bennett'])
  expect(weapons.kept.map((w) => w.key)).toContain('SacrificialSword')
  expect(weapons.kept).toHaveLength(weapons.notInImport)
  // (the file has none of the kind: all of them)
  expect(artifacts.kept.map((a) => a.setKey)).toEqual(['CrimsonWitchOfFlames'])
  expect(artifacts.kept).toHaveLength(artifacts.notInImport)
})
