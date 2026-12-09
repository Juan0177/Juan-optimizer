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
  it('follow a new key and a removal made without notifying (an import’s changeId)', () => {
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

  it('a changeId leaves only the new key', () => {
    const things = manager()
    things.set('a', { n: 1 })
    expect(things.keys).toEqual(['a'])
    expect(things.changeId('a', 'z')).toBe(true)
    expect(things.keys).toEqual(['z'])
    expect(things.get('z')?.n).toBe(1)
  })
})
