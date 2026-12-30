// @vitest-environment jsdom
import type { KVBatch } from '@genshin-optimizer/common/database'
import { DB_SLOTS, SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { holdDatabases, useBusySignal } from '@genshin-optimizer/gi/ui'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useRemoteSaves } from './useRemoteSaves'

const remote = vi.hoisted(() => ({
  save: undefined as ((batch: KVBatch, isOwn: boolean) => void) | undefined,
}))
vi.mock('@genshin-optimizer/common/database', async (original) => ({
  ...(await original<object>()),
  followRemoteSaves: (listener: (batch: KVBatch, isOwn: boolean) => void) => {
    remote.save = listener
    return () => {
      remote.save = undefined
    }
  },
}))

const realLocation = window.location
const reload = vi.fn()
let visibility: DocumentVisibilityState
function show(state: DocumentVisibilityState) {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}

/** The page with its databases, `isRunning`: while a run goes on */
function openPage() {
  const setDatabases = vi.fn()
  const databases = DB_SLOTS.map(
    (index) => new ArtCharDatabase(index, new SandboxStorage())
  )
  const page = renderHook(
    ({ isRunning }) => {
      useBusySignal(isRunning)
      useRemoteSaves(1, databases, setDatabases)
    },
    { initialProps: { isRunning: false } }
  )
  return {
    databases,
    setDatabases,
    setRunning: (isRunning: boolean) => page.rerender({ isRunning }),
  }
}
/** Another tab saves these, and it settles */
const otherTabSaves = (...keys: string[]) =>
  act(() => {
    remote.save?.(
      { clear: false, entries: keys.map((key) => [key, '1']) },
      false
    )
    vi.advanceTimersByTime(1000)
  })
const settle = () => act(() => vi.advanceTimersByTime(1000))

beforeEach(() => {
  vi.useFakeTimers()
  reload.mockClear()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility
  )
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, reload },
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: realLocation,
  })
})

describe('what another tab saves', () => {
  it('shows here once it has settled', () => {
    const { setDatabases } = openPage()
    otherTabSaves('char_Amber')
    expect(setDatabases).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
  })

  it.each([2, 10])('shows in the database it is of: %i', (slot) => {
    const { databases, setDatabases } = openPage()
    otherTabSaves(`extraDatabase_${slot}`)
    const after: ArtCharDatabase[] = setDatabases.mock.calls[0][0]
    expect(
      after.flatMap((db, i) => (db === databases[i] ? [] : [i + 1]))
    ).toEqual([slot])
    expect(after[slot - 1].dbIndex).toBe(slot)
  })

  it('loads the page again when another database is in use there', () => {
    openPage()
    otherTabSaves('dbIndex')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a save', 'char_Amber'],
    ['another database in use', 'dbIndex'],
  ])('waits for the end of a run: %s', (_, key) => {
    const { setDatabases, setRunning } = openPage()
    const answers = () =>
      setDatabases.mock.calls.length + reload.mock.calls.length
    setRunning(true)
    otherTabSaves(key)
    expect(answers()).toBe(0)
    setRunning(false)
    settle()
    expect(answers()).toBe(1)
  })

  it('waits for what goes on whatever page is shown', () => {
    const { setDatabases } = openPage()
    const letGo = holdDatabases()
    otherTabSaves('char_Amber')
    expect(setDatabases).not.toHaveBeenCalled()
    letGo()
    settle()
    expect(setDatabases).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a save', 'char_Amber'],
    ['another database in use', 'dbIndex'],
  ])('waits until the tab is shown: %s', (_, key) => {
    const { setDatabases } = openPage()
    const answers = () =>
      setDatabases.mock.calls.length + reload.mock.calls.length
    show('hidden')
    otherTabSaves(key)
    expect(answers()).toBe(0)
    show('visible')
    settle()
    expect(answers()).toBe(1)
  })
})

describe('what the sync takes in', () => {
  const takenIn = (...keys: string[]) =>
    act(() =>
      remote.save?.(
        { clear: false, entries: keys.map((key) => [key, '1']) },
        true
      )
    )

  it('shows at once: the databases that hold what was before are left behind', () => {
    const { setDatabases } = openPage()
    takenIn('char_Amber', 'extraDatabase_2')
    expect(setDatabases).toHaveBeenCalledTimes(1)
    settle()
    expect(setDatabases).toHaveBeenCalledTimes(1)
  })

  it('takes a save of another tab along that was about to show', () => {
    const { setDatabases } = openPage()
    act(() =>
      remote.save?.({ clear: false, entries: [['char_Lisa', '1']] }, false)
    )
    takenIn('char_Amber')
    settle()
    expect(setDatabases).toHaveBeenCalledTimes(1)
  })
})
