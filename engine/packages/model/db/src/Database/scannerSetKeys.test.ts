import { createTestDBStorage } from '@genshin-optimizer/common/database'
import { describe, expect, it } from 'vitest'
import { ArtCharDatabase } from './ArtCharDatabase'

const piece = (setKey: string, slotKey: 'flower' | 'plume') => ({
  setKey,
  slotKey,
  level: 20,
  rarity: 5,
  mainStatKey: slotKey === 'flower' ? 'hp' : 'atk',
  location: '',
  lock: false,
  substats: [
    { key: 'critRate_', value: 3.9 },
    { key: 'critDMG_', value: 7.8 },
    { key: 'atk_', value: 5.8 },
    { key: 'enerRech_', value: 6.5 },
  ],
})

describe('GOOD artifact set keys', () => {
  it("reads scanners' keys for the 7.3 sets (from their official names), and leaves out a set it doesn't know instead of filing it under another", () => {
    const database = new ArtCharDatabase(1, createTestDBStorage('go'))
    const result = database.importGOOD(
      {
        format: 'GOOD',
        source: 'Scanner',
        version: 2,
        artifacts: [
          piece('EpochalAdvent', 'flower'),
          piece('EmpyreanSojourn', 'plume'),
          piece('NotASetYet', 'flower'),
          piece('LegacyOfTheFirstChronicle', 'plume'),
        ],
      } as never,
      false,
      false,
      false
    )
    expect(database.arts.values.map((a) => a.setKey).sort()).toEqual([
      'LegacyOfTheFirstChronicle',
      'LegacyOfTheFirstChronicle',
      'PreludeOfTheKingfisherCanopy',
    ])
    expect(
      result?.artifacts.invalid.map((a) => (a as { setKey: string }).setKey)
    ).toEqual(['NotASetYet'])
  })

  it('exports the official names, which come back as the same pieces', () => {
    const from = (artifacts: object[]) => {
      const database = new ArtCharDatabase(1, createTestDBStorage('go'))
      const file = { format: 'GOOD', source: 'Scanner', version: 2, artifacts }
      database.importGOOD(file as never, false, false, false)
      return database
    }
    const database = from([
      piece('LegacyOfTheFirstChronicle', 'flower'),
      piece('PreludeOfTheKingfisherCanopy', 'plume'),
      piece('GladiatorsFinale', 'plume'),
    ])
    const good = JSON.parse(JSON.stringify(database.exportGOOD()))
    expect(good.artifacts.map((a: { setKey: string }) => a.setKey)).toEqual([
      'EpochalAdvent',
      'EmpyreanSojourn',
      'GladiatorsFinale',
    ])
    const result = database.importGOOD(good, false, false, false)
    expect(result.artifacts.unchanged).toHaveLength(3)
    expect(result.artifacts.invalid).toHaveLength(0)
    const other = new ArtCharDatabase(2, createTestDBStorage('go'))
    other.importGOOD(good, false, false, false)
    expect(other.arts.values.map((a) => a.setKey)).toEqual(
      database.arts.values.map((a) => a.setKey)
    )
    expect(other.arts.keys).toEqual(database.arts.keys)
  })
})
