// @vitest-environment jsdom
import {
  getAppStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import { useDatabases, withSlot } from '@genshin-optimizer/common/database-ui'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { act, renderHook } from '@testing-library/react'

/** The app's storage with a database in use, and another saved in slot 3 */
function save() {
  const storage = getAppStorage()
  storage.clear()
  const other = new ArtCharDatabase(3, new SandboxStorage())
  other.teams.new({ name: 'In slot 3' })
  other.toExtraLocalDB()
  new ArtCharDatabase(1, storage).teams.new({ name: 'In use' })
  return storage
}
const names = (database: ArtCharDatabase) =>
  database.teams.values.map((team) => team.name)

describe('the four databases', () => {
  it('open when they are asked for: at the start, only the one in use', () => {
    const storage = save()
    const read = vi.spyOn(storage, 'getString')
    const { result } = renderHook(() => useDatabases(ArtCharDatabase, 1))
    const [databases] = result.current
    expect(databases).toHaveLength(4)
    expect(names(databases[0])).toEqual(['In use'])
    const slotsRead = () =>
      read.mock.calls.filter(([key]) => key.startsWith('extraDatabase_'))
    expect(slotsRead()).toEqual([])
    expect(names(databases[2])).toEqual(['In slot 3'])
    expect(databases[2]).toBe(databases[2])
    expect(databases[2].dbIndex).toBe(3)
    expect(names(databases[1])).toEqual([])
    expect(slotsRead()).toEqual([['extraDatabase_3'], ['extraDatabase_2']])
    read.mockRestore()
  })

  it('keep the others as they are, open or not, when one is changed', () => {
    save()
    const { result } = renderHook(() => useDatabases(ArtCharDatabase, 1))
    const [before] = result.current
    const opened = before[2]
    const imported = new ArtCharDatabase(1, new SandboxStorage())
    act(() =>
      result.current[1]((databases) => withSlot(databases, 0, () => imported))
    )
    const [after] = result.current
    expect(after).not.toBe(before)
    expect(after[0]).toBe(imported)
    expect(before[0]).not.toBe(imported)
    expect(after[2]).toBe(opened)
    expect(after).toHaveLength(4)
    expect(after[3]).toBe(before[3])
  })

  it('save no copy of the one in use at the start', async () => {
    vi.useFakeTimers()
    const storage = save()
    const before = new Map(storage.entries)
    renderHook(() => useDatabases(ArtCharDatabase, 1))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(new Map(storage.entries)).toEqual(before)
    vi.useRealTimers()
  })
})
