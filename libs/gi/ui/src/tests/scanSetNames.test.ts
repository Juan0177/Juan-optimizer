/** A screenshot's set is read by the name the game shows, which is not always our key */
import {
  findBestArtifact,
  parseSetKeys,
} from '@genshin-optimizer/gi/art-scanner'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import names from '../../../dm-localization/assets/locales/en/artifactNames_gen.json'

const nameOf = (key: string) => (names as Record<string, string>)[key]

describe('the set of a screenshot', () => {
  it.each(
    allArtifactSetKeys.map((key) => [nameOf(key), key])
  )('reads “%s”', (name, key) => {
    expect([...parseSetKeys([`${name}:`])]).toEqual([key])
    // (a letter misread, a line above it)
    expect([...parseSetKeys(['HP+568', `${name.slice(0, -1)}1:`])]).toEqual([
      key,
    ])
  })

  it.each([
    ['Legacy of the First Chronicle', 'LegacyOfTheFirstChronicle'],
    ['Prelude of the Kingfisher Canopy', 'PreludeOfTheKingfisherCanopy'],
  ])('still reads the beta name “%s”', (name, key) => {
    expect([...parseSetKeys([`${name}:`])]).toEqual([key])
  })

  it('and so its stars, level and main stat', () => {
    const [artifact] = findBestArtifact(
      new Set([5]),
      parseSetKeys(['Epochal Advent:']),
      new Set(['plume'] as const),
      [
        { key: 'critDMG_', value: 25.6 },
        { key: 'critRate_', value: 3.5 },
        { key: 'def', value: 19 },
        { key: 'hp', value: 568 },
      ],
      [],
      new Set(['atk'] as const),
      [{ mainStatValue: 311 }],
      ''
    )
    expect(artifact).toMatchObject({
      setKey: 'LegacyOfTheFirstChronicle',
      slotKey: 'plume',
      rarity: 5,
      level: 20,
      mainStatKey: 'atk',
    })
  })
})
