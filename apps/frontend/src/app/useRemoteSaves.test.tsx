// @vitest-environment jsdom
import type { KVBatch } from '@genshin-optimizer/common/database'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useBusySignal } from '@genshin-optimizer/gi/ui'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useRemoteSaves } from './useRemoteSaves'

const remote = vi.hoisted(() => ({
  save: undefined as ((batch: KVBatch) => void) | undefined,
}))
vi.mock('@genshin-optimizer/common/database', async (original) => ({
  ...(await original<object>()),
  followRemoteSaves: (listener: (batch: KVBatch) => void) => {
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
  const databases = ([1, 2, 3, 4] as const).map(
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
    setDatabases,
    setRunning: (isRunning: boolean) => page.rerender({ isRunning }),
  }
}
/** Another tab saves these, and it settles */
const otherTabSaves = (...keys: string[]) =>
  act(() => {
    remote.save?.({ clear: false, entries: keys.map((key) => [key, '1']) })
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
