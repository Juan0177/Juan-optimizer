import { DBLocalStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from './ArtCharDatabase'

const dbStorage = new DBLocalStorage(localStorage)
const dbIndex = 1
let database = new ArtCharDatabase(dbIndex, dbStorage)

describe('Database', () => {
  beforeEach(() => {
    dbStorage.clear()
    database = new ArtCharDatabase(dbIndex, dbStorage)
  })
  test('initialValue', () => {
    expect(database.dbMeta.get().gender).toEqual('F')
  })
  test('DataEntry.set', () => {
    expect(database.dbMeta.get().name).toEqual('Database 1')

    database.dbMeta.set({ name: 'test' })
    expect(database.dbMeta.get().name).toEqual('test')

    database.dbMeta.set((dbMeta) => {
      dbMeta.name = `test ${dbMeta.name}`
    })
    expect(database.dbMeta.get().name).toEqual('test test')

    database.dbMeta.set(({ name }) => ({ name: `test ${name}` }))
    expect(database.dbMeta.get().name).toEqual('test test test')
  })
  test('DataEntry.clear preserves listeners and resets defaults', () => {
    const names: string[] = []
    const unfollow = database.dbMeta.follow((_reason, meta) => {
      names.push(meta.name)
    })
    database.dbMeta.set({ name: 'Custom' })
    database.clear()
    database.dbMeta.set({ name: 'Renamed After Clear' })
    unfollow()

    expect(names).toEqual(['Custom', 'Database 1', 'Renamed After Clear'])
  })
  test('DBMetaEntry validates fields and rejects non-string optCharKey', () => {
    expect(
      database.dbMeta.validate({
        name: 123,
        lastEdit: Number.NaN,
        gender: 'X',
        optCharKey: 'NotAChar',
      })
    ).toEqual({
      name: 'Database 1',
      lastEdit: 0,
      gender: 'F',
      optCharKey: undefined,
    })
    expect(database.dbMeta.validate({ optCharKey: 42 })).toBeUndefined()
    expect(database.dbMeta.validate(null)).toBeUndefined()
  })
})
