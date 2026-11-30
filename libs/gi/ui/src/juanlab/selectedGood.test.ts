import { describe, expect, it } from 'vitest'
import { selectedGood } from './EnkaUidImport'

// juanlab: what the UID import's preview brings in for the characters picked
const good = {
  format: 'GOOD',
  source: 'Genshin Optimizer',
  version: 2,
  characters: [{ key: 'Mavuika' }, { key: 'Citlali' }],
  weapons: [
    { id: 'w1', key: 'AThousandBlazingSuns', location: 'Mavuika' },
    { id: 'w2', key: 'CalamityQueller', location: '' },
    { id: 'w3', key: 'StarcallersWatch', location: 'Citlali' },
  ],
  artifacts: [
    { id: 'a1', setKey: 'ObsidianCodex', location: 'Mavuika' },
    { id: 'a2', setKey: 'ObsidianCodex', location: '' },
    { id: 'a3', setKey: 'ScrollOfTheHeroOfCinderCity', location: 'Citlali' },
  ],
  builds: [
    {
      characterKey: 'Mavuika',
      weaponId: 'w1',
      artifactIds: { flower: 'a1' },
    },
    {
      characterKey: 'Mavuika',
      weaponId: 'w2',
      artifactIds: { flower: 'a2', plume: undefined },
    },
    { characterKey: 'Citlali', weaponId: 'w3', artifactIds: { flower: 'a3' } },
  ],
} as never

const ids = (list?: { id?: string }[]) => list?.map((x) => x.id)

describe('selectedGood', () => {
  it('keeps the characters picked, what they wear and their saved builds’ pieces', () => {
    const out = selectedGood(good, new Set(['Mavuika']), true)
    expect(out.characters?.map((c) => c.key)).toEqual(['Mavuika'])
    // (w2 and a2: an older Akasha build's, unequipped)
    expect(ids(out.weapons)).toEqual(['w1', 'w2'])
    expect(ids(out.artifacts)).toEqual(['a1', 'a2'])
    expect(out.builds).toHaveLength(2)
  })
  it('without gear: only the characters, no builds', () => {
    const out = selectedGood(good, new Set(['Citlali']), false)
    expect(out.characters?.map((c) => c.key)).toEqual(['Citlali'])
    expect(out.weapons).toBeUndefined()
    expect(out.artifacts).toBeUndefined()
    expect(out.builds).toEqual([])
  })
  it('an Enka showcase has no builds to add', () => {
    const { builds: _, ...enka } = good as { builds: unknown }
    const out = selectedGood(enka as never, new Set(['Citlali']), true)
    expect('builds' in out).toBe(false)
    expect(ids(out.weapons)).toEqual(['w3'])
  })
})
