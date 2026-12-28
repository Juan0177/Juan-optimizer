import { Database } from './Database'
import { DataManagerBase } from './DataManagerBase'
import { SandboxStorage } from './SandboxStorage'

type Thing = { n: number }
const manager = () =>
  new DataManagerBase<
    string,
    'things',
    Thing & { id: string },
    Thing,
    Database
  >(new Database(new SandboxStorage()), 'things')

describe('a data manager’s cached keys, values and entries', () => {
  it('follow a new key and a removal made without notifying', () => {
    const things = manager()
    things.set('a', { n: 1 })
    expect(things.keys).toEqual(['a'])
    things.set('b', { n: 2 }, false)
    expect(things.keys).toEqual(['a', 'b'])
    things.remove('a', false)
    expect(things.keys).toEqual(['b'])
    expect(things.values.map((x) => x.n)).toEqual([2])
    expect(things.entries.map(([k]) => k)).toEqual(['b'])
  })
})

describe('the ids of new entries', () => {
  it('are never used again, here or in another database, and keep their order', () => {
    const things = manager()
    const others = manager()
    const ids = Array.from({ length: 50 }, () => {
      const id = things.generateKey()
      things.set(id, { n: 1 })
      things.remove(id)
      return [id, others.generateKey()]
    }).flat()
    expect(new Set(ids).size).toBe(100)
    expect([...ids].sort()).toEqual(ids)
    expect(ids.filter((id) => !/^thing_[a-z][a-z0-9]{14}$/.test(id))).toEqual(
      []
    )
  })
})

describe('who follows an entry', () => {
  it('still does after it was removed and put back (Undo)', () => {
    const things = manager()
    things.set('a', { n: 1 })
    const seen: string[] = []
    const unfollow = things.follow('a', (_, reason) => seen.push(reason))
    things.remove('a')
    things.set('a', { n: 1 })
    things.set('a', { n: 2 })
    expect(seen).toEqual(['remove', 'update', 'new', 'update'])
    unfollow()
    things.set('a', { n: 3 })
    expect(seen).toHaveLength(4)
  })
})
