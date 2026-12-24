import { createTestDBStorage } from '@genshin-optimizer/common/database'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '../ArtCharDatabase'

describe('DisplayArchiveEntry', () => {
  it('an entry from before the element filter keeps its other choices', () => {
    const database = new ArtCharDatabase(1, createTestDBStorage('go'))
    const character = {
      rarity: [5],
      weaponType: ['bow'],
      sortOrder: 'asc',
      sortOrderBy: 'rarity',
    }
    expect(database.displayArchive.validate({ character })?.character).toEqual({
      ...character,
      element: [...allElementKeys],
    })
  })
})
