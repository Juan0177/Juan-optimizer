import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase, randomDevArtifact } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { unequipArtifacts } from '../components/character/editor/unequipArtifacts'

/** A player request: one Unequip on the character's page, for gearing another team (Imaginarium) */
describe('Unequip artifacts', () => {
  const setup = () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.getWithInitWeapon('Fischl')
    database.chars.getWithInitWeapon('Bennett')
    const flower = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Fischl',
    })
    const plume = database.arts.new({
      ...randomDevArtifact('plume'),
      location: 'Fischl',
    })
    return { database, flower, plume }
  }

  it('moves every artifact the character wears to the inventory, its weapon staying', () => {
    const { database, flower, plume } = setup()
    const weapon = database.chars.get('Fischl')!.equippedWeapon
    const { count } = unequipArtifacts(database, 'Fischl')
    expect(count).toBe(2)
    expect(database.arts.get(flower)!.location).toBe('')
    expect(database.arts.get(plume)!.location).toBe('')
    expect(
      Object.values(database.chars.get('Fischl')!.equippedArtifacts).filter(
        Boolean
      )
    ).toEqual([])
    expect(database.chars.get('Fischl')!.equippedWeapon).toBe(weapon)
  })

  it('puts them back on undo, leaving a piece another character took since and a slot filled since', () => {
    const { database, flower, plume } = setup()
    const { undo } = unequipArtifacts(database, 'Fischl')
    // (Bennett took the plume; Fischl got another flower)
    database.arts.set(plume, { location: 'Bennett' })
    const other = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Fischl',
    })
    undo()
    expect(database.arts.get(plume)!.location).toBe('Bennett')
    expect(database.arts.get(flower)!.location).toBe('')
    expect(database.chars.get('Fischl')!.equippedArtifacts.flower).toBe(other)
    // (nothing moved since: everything goes back)
    const again = setup()
    unequipArtifacts(again.database, 'Fischl').undo()
    expect(again.database.chars.get('Fischl')!.equippedArtifacts).toMatchObject(
      { flower: again.flower, plume: again.plume }
    )
  })

  it('unequips a Traveler’s artifacts (every element’s) and puts them back', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.getWithInitWeapon('TravelerGeo')
    const flower = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Traveler',
    })
    const { count, undo } = unequipArtifacts(database, 'TravelerGeo')
    expect(count).toBe(1)
    expect(database.arts.get(flower)!.location).toBe('')
    undo()
    expect(database.arts.get(flower)!.location).toBe('Traveler')
    expect(database.chars.get('TravelerGeo')!.equippedArtifacts.flower).toBe(
      flower
    )
  })

  it('does nothing for a character with no artifacts', () => {
    const { database } = setup()
    expect(unequipArtifacts(database, 'Bennett').count).toBe(0)
  })
})
