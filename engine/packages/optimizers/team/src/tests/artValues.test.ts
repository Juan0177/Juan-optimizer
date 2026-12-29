import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import { describe, expect, it } from 'vitest'
import { teamOptArtValues } from '../evaluate'

const sands = (more: Partial<ICachedArtifact> = {}) =>
  ({
    id: 'sands',
    setKey: 'EmblemOfSeveredFate',
    slotKey: 'sands',
    rarity: 5,
    level: 12,
    mainStatKey: 'enerRech_',
    substats: [
      { key: 'critRate_', value: 3.9, accurateValue: 3.89 },
      { key: 'atk', value: 19, accurateValue: 19.45 },
      { key: '', value: 0, accurateValue: 0 },
    ],
    ...more,
  }) as unknown as ICachedArtifact

describe("an artifact's stats as a search reads them", () => {
  it('are its set, its main stat and its substats, the percentages as shares', () => {
    expect(teamOptArtValues(sands(), 0)).toEqual({
      EmblemOfSeveredFate: 1,
      enerRech_: getMainStatValue('enerRech_', 5, 12),
      critRate_: 3.89 / 100,
      atk: 19.45,
    })
  })

  it('count the main stat at the level assumed, once that is higher', () => {
    const art = sands()
    const mainAt = (assumed: number) =>
      teamOptArtValues(art, assumed)['enerRech_']
    expect(mainAt(20)).toBe(getMainStatValue('enerRech_', 5, 20))
    expect(mainAt(4)).toBe(getMainStatValue('enerRech_', 5, 12))
    expect(mainAt(20)).toBe(getMainStatValue('enerRech_', 5, 20))
  })

  it('are read once for an artifact, and again for another with its id', () => {
    const art = sands()
    expect(teamOptArtValues(art, 20)).toBe(teamOptArtValues(art, 20))
    const levelled = sands({ level: 20 })
    expect(teamOptArtValues(levelled, 0)['enerRech_']).toBe(
      getMainStatValue('enerRech_', 5, 20)
    )
  })
})
