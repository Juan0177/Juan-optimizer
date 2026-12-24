import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ArtifactSlotKey, LocationKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { undoableGearChange } from './gearUndo'

/** Hu Tao and Xiangling with their gear on, and a spare flower and polearm */
function wardrobe() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const art = (slotKey: ArtifactSlotKey, location: LocationKey) =>
    database.arts.new({
      setKey: 'CrimsonWitchOfFlames',
      slotKey,
      rarity: 5,
      level: 20,
      mainStatKey: slotKey === 'plume' ? 'atk' : 'hp',
      substats: [],
      location,
      lock: false,
    })
  const polearm = (location: LocationKey) =>
    database.weapons.new({
      key: 'StaffOfHoma',
      level: 90,
      ascension: 6,
      refinement: 1,
      location,
      lock: false,
    })
  for (const key of ['HuTao', 'Xiangling'] as const)
    database.chars.getWithInitWeapon(key)
  const flowers = {
    hers: art('flower', 'HuTao'),
    another: art('flower', 'Xiangling'),
    spare: art('flower', ''),
  }
  art('plume', 'HuTao')
  polearm('HuTao')
  const spareWeapon = polearm('')
  /** Who has what on */
  const worn = () =>
    Object.fromEntries(
      [...database.arts.values, ...database.weapons.values]
        .filter((piece) => piece.location)
        .map((piece) => [piece.id, piece.location])
    )
  return { database, flowers, spareWeapon, worn }
}

describe('undoing a change of gear', () => {
  it('gives another character its piece back', () => {
    const { database, flowers, worn } = wardrobe()
    const before = worn()
    const undo = undoableGearChange(database, undefined, () =>
      database.arts.set(flowers.another, { location: 'HuTao' })
    )
    expect(database.arts.get(flowers.hers)!.location).toBe('Xiangling')
    undo()
    expect(worn()).toEqual(before)
  })

  it('puts on what was taken off, and takes off what nobody wore', () => {
    const { database, flowers, spareWeapon, worn } = wardrobe()
    const before = worn()
    const undo = undoableGearChange(database, undefined, () => {
      database.arts.set(flowers.spare, { location: 'HuTao' })
      database.weapons.set(spareWeapon, { location: 'HuTao' })
    })
    expect(worn()).not.toEqual(before)
    undo()
    expect(worn()).toEqual(before)
  })

  it('puts every artifact taken off back on', () => {
    const { database, worn } = wardrobe()
    const before = worn()
    const undo = undoableGearChange(database, undefined, () => {
      for (const { id, location } of database.arts.values)
        if (location === 'HuTao') database.arts.set(id, { location: '' })
    })
    undo()
    expect(worn()).toEqual(before)
  })

  it('of a saved build moves nothing on the characters', () => {
    const { database, flowers, worn } = wardrobe()
    const before = worn()
    const artifactIds = {
      ...Object.fromEntries(allArtifactSlotKeys.map((k) => [k, undefined])),
      flower: flowers.hers,
    } as Record<ArtifactSlotKey, string | undefined>
    const buildId = database.builds.new({ characterKey: 'HuTao', artifactIds })
    const flower = () => database.builds.get(buildId)!.artifactIds.flower
    const undo = undoableGearChange(database, buildId, () =>
      database.builds.set(buildId, {
        artifactIds: { ...artifactIds, flower: flowers.another },
      })
    )
    expect(flower()).toBe(flowers.another)
    undo()
    expect(flower()).toBe(flowers.hers)
    expect(worn()).toEqual(before)
  })

  it('leaves out a piece deleted since', () => {
    const { database, flowers } = wardrobe()
    const undo = undoableGearChange(database, undefined, () =>
      database.arts.set(flowers.spare, { location: 'HuTao' })
    )
    database.arts.remove(flowers.hers)
    expect(undo).not.toThrow()
    expect(database.arts.get(flowers.hers)).toBeUndefined()
    expect(database.arts.get(flowers.spare)!.location).toBe('')
  })
})
