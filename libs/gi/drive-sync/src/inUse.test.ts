import { followRuns, isFree, isRunElsewhere } from './inUse'

const busy = vi.hoisted(() => ({
  now: false,
  listeners: new Set<() => void>(),
}))
vi.mock('@genshin-optimizer/gi/ui', () => ({
  isAppBusy: () => busy.now,
  followAppBusy: (listener: () => void) => {
    busy.listeners.add(listener)
    return () => busy.listeners.delete(listener)
  },
}))
const setBusy = (now: boolean) => {
  busy.now = now
  for (const listener of busy.listeners) listener()
}

/** The locks that the site's tabs hold */
const held: { name: string }[] = []
beforeEach(() => {
  vi.useFakeTimers()
  held.length = 0
  busy.now = false
  vi.stubGlobal('navigator', {
    locks: {
      request: async (
        name: string,
        _: LockOptions,
        act: () => Promise<void>
      ) => {
        const lock = { name }
        held.push(lock)
        await act()
        held.splice(held.indexOf(lock), 1)
      },
      query: async () => ({ held: [...held] }),
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('tells the other tabs of a run, as long as it goes on', async () => {
  const stop = followRuns()
  setBusy(true)
  // (a page that loads is no run)
  await vi.advanceTimersByTimeAsync(300)
  setBusy(false)
  await vi.advanceTimersByTimeAsync(1000)
  expect(held).toEqual([])
  setBusy(true)
  await vi.advanceTimersByTimeAsync(600)
  setBusy(true)
  expect(held).toHaveLength(1)
  // (its own is no other one's)
  expect(await isRunElsewhere()).toBe(false)
  busy.now = false
  expect(await isRunElsewhere()).toBe(true)
  setBusy(false)
  await vi.advanceTimersByTimeAsync(0)
  expect(held).toEqual([])
  expect(await isRunElsewhere()).toBe(false)
  setBusy(true)
  await vi.advanceTimersByTimeAsync(600)
  expect(held).toHaveLength(1)
  stop()
  await vi.advanceTimersByTimeAsync(0)
  expect(held).toEqual([])
  expect(busy.listeners.size).toBe(0)
})

it('is not free during a run, also when the player asks for it', () => {
  expect(isFree(true)).toBe(true)
  busy.now = true
  expect(isFree(true)).toBe(false)
})

it('waits for a dialog to close and for what is typed', () => {
  vi.setSystemTime(100_000)
  const input = document.body.appendChild(document.createElement('input'))
  expect(isFree(false)).toBe(true)
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.className = 'MuiModal-root'
  expect(isFree(false)).toBe(false)
  expect(isFree(true)).toBe(true)
  dialog.setAttribute('aria-hidden', 'true')
  expect(isFree(false)).toBe(true)
  input.focus()
  expect(isFree(false)).toBe(true)
  document.body.replaceChildren()
})
