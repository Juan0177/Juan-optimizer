import { sortFunction } from './sortFilters'

type Item = { id: number; name: string; level: number; favorite: boolean }
const items: Item[] = Array.from({ length: 200 }, (_, id) => ({
  id,
  name: ['Émilie', 'emilie', 'Zoë', 'Amber', '10', '9', ''][(id * 7) % 7],
  level: [1, 90, 20, 20, 80][(id * 13) % 5],
  favorite: id % 3 === 0,
}))
const configs = {
  name: (item: Item) => item.name,
  level: (item: Item) => item.level,
  favorite: (item: Item) => (item.favorite ? 1 : 0),
}
const inOrder = (
  keys: (keyof typeof configs)[],
  ascending: boolean,
  bypass?: (keyof typeof configs)[]
) => [...items].sort(sortFunction(keys, ascending, configs, bypass))

describe('sortFunction', () => {
  it('compares by each key in turn, equal items staying as they were', () => {
    const expected = [...items].sort(
      (a, b) => b.level - a.level || a.name.localeCompare(b.name) || a.id - b.id
    )
    expect(inOrder(['level', 'name'], false)).toEqual(expected)
  })
  it('turns around when ascending, but not the keys that keep their direction', () => {
    const expected = [...items].sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) ||
        a.level - b.level ||
        b.name.localeCompare(a.name) ||
        a.id - b.id
    )
    expect(inOrder(['favorite', 'level', 'name'], true, ['favorite'])).toEqual(
      expected
    )
  })
  it('works out what an item is sorted by once', () => {
    const level = vi.fn(configs.level)
    const name = vi.fn(configs.name)
    const sorted = [...items].sort(
      sortFunction(['level', 'name'], false, { level, name })
    )
    expect(sorted).toEqual(inOrder(['level', 'name'], false))
    expect(level).toHaveBeenCalledTimes(items.length)
    expect(name.mock.calls.length).toBeLessThanOrEqual(items.length)
  })
  it('sorts plain keys, and leaves a list without sort keys alone', () => {
    expect(
      ['b', 'c', 'a'].sort(sortFunction(['id'], false, { id: (key) => key }))
    ).toEqual(['a', 'b', 'c'])
    expect(inOrder([], false)).toEqual(items)
  })
})
