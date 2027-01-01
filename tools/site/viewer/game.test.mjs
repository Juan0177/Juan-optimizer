import { expect, it } from 'vitest'
import { artOf, gameFacts } from './game.mjs'

const isPicture = (bytes) => bytes.subarray(1, 4).toString() === 'PNG'

it('knows names, rarities, elements and releases', () => {
  const { characters, weapons, sets, guides, releases } = gameFacts()
  expect(characters.Furina).toEqual({
    ...{ name: 'Furina', rarity: 5, element: 'hydro' },
  })
  expect(characters.TravelerDendro.element).toBe('dendro')
  expect(weapons.FavoniusSword).toEqual({ name: 'Favonius Sword', rarity: 4 })
  expect(sets.GoldenTroupe).toBe('Golden Troupe')
  expect(guides).toMatchObject({
    ...{ 'hu-tao': 'HuTao', 'cryo-traveler': 'TravelerCryo' },
  })
  const days = releases.map(([, day]) => day)
  expect(days).toEqual(days.toSorted().reverse())
})
it('has the pictures of characters, weapons and sets', () => {
  for (const [kind, key] of [
    ['character', 'Furina'],
    ['character', 'TravelerF'],
    ['weapon', 'FavoniusSword'],
    ['set', 'GoldenTroupe'],
    ['set', 'PrayersForWisdom'],
  ])
    expect([key, isPicture(artOf(kind, key))]).toEqual([key, true])
})
it('gives out no other file', () => {
  expect(artOf('character', '../../../../package')).toBeUndefined()
  expect(artOf('character', 'Nobody')).toBeUndefined()
  expect(artOf('constructor', 'Furina')).toBeUndefined()
})
