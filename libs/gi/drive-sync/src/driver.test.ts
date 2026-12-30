import { DBCachedStorage } from '@genshin-optimizer/common/database'
import { DriveError } from './drive'
import { Driver } from './driver'
import { getShown, showOff } from './shown'
import type { Env, SlotResult } from './sync'
import type { Slot } from './versions'

const mocks = vi.hoisted(() => ({
  round: vi.fn(),
  storage: undefined as DBCachedStorage | undefined,
}))
vi.mock('@genshin-optimizer/common/database', async (original) => ({
  ...(await original<object>()),
  getAppStorage: () => mocks.storage,
}))
vi.mock('./sync', () => ({ syncAll: mocks.round }))
vi.mock('./inUse', () => ({ followInput: () => () => undefined }))

const results = (result: SlotResult = 'same') =>
  new Map<Slot, SlotResult>([
    [1, result],
    [2, 'same'],
  ])
let visibility: DocumentVisibilityState
const showPage = (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}
let isFree: boolean
let isOtherTabBusy: boolean
let driver: Driver
const onSignedOut = vi.fn()
const onAsked = vi.fn()

/** What is in the database now, and what the last round left */
let texts: Map<string, string>
const change = (value: string) => {
  texts = new Map([['team_1', value]])
  mocks.storage!.setString('team_1', value)
}
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000)
const rounds = () => mocks.round.mock.calls.length

beforeEach(async () => {
  vi.useFakeTimers()
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility
  )
  vi.stubGlobal('navigator', {
    locks: {
      request: async (
        _: string,
        { ifAvailable }: LockOptions,
        act: (lock: unknown) => unknown
      ) => act(isOtherTabBusy && ifAvailable ? null : {}),
    },
  })
  visibility = 'visible'
  isFree = true
  isOtherTabBusy = false
  texts = new Map()
  mocks.storage = new DBCachedStorage([], { write: async () => undefined })
  const recent: Env['recent'] = new Map()
  const env = {
    recent,
    device: {
      activeSlot: () => 1,
      read: (slot: Slot) => (slot === 1 ? { texts } : { texts, copy: '' }),
      isFree: async () => isFree,
    },
  } as unknown as Env
  mocks.round.mockReset().mockImplementation(async () => {
    recent.set(1, { before: texts } as never)
    return results()
  })
  onSignedOut.mockReset()
  onAsked.mockReset()
  showOff({ account: { id: 'a', email: 'a@example.com' } })
  driver = new Driver({ env, onAsked, onSignedOut })
  driver.start()
  await seconds(1)
  expect(rounds()).toBe(1)
  mocks.round.mockClear()
})
afterEach(() => {
  driver.stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('looks each minute while the page is shown, and as it is shown again', async () => {
  await seconds(59)
  expect(rounds()).toBe(0)
  await seconds(1)
  expect(rounds()).toBe(1)
  expect(getShown().syncedAt).toBe(Date.now())
  showPage('hidden')
  await seconds(600)
  expect(rounds()).toBe(2)
  showPage('visible')
  await seconds(0)
  expect(rounds()).toBe(3)
  // (just looked)
  showPage('hidden')
  showPage('visible')
  await seconds(5)
  expect(rounds()).toBe(3)
})

it('saves a change after a pause, and does not wait for one too long', async () => {
  change('1')
  await seconds(4)
  change('2')
  await seconds(4)
  expect(rounds()).toBe(0)
  await seconds(1)
  expect(rounds()).toBe(1)
  for (let i = 0; i < 9; i++) {
    change(`a${i}`)
    await seconds(3)
  }
  expect(rounds()).toBe(1)
  change('b')
  await seconds(3)
  expect(rounds()).toBe(2)
})

it('saves a change at once when the page goes out of sight', async () => {
  change('1')
  await seconds(1)
  showPage('hidden')
  await seconds(0)
  expect(rounds()).toBe(1)
})

it('does nothing for a save that changed none of the data', async () => {
  mocks.storage!.setString('teamOptRun_1', '{}')
  await seconds(20)
  expect(rounds()).toBe(0)
  await seconds(40)
  expect(rounds()).toBe(1)
})

it('leaves the round to another tab that has one', async () => {
  isOtherTabBusy = true
  await seconds(60)
  expect(rounds()).toBe(0)
  isOtherTabBusy = false
  await seconds(3)
  expect(rounds()).toBe(1)
})

it('waits for a moment to take in what another device did, asking Drive nothing', async () => {
  mocks.round.mockResolvedValue(results('waiting'))
  await seconds(60)
  expect(rounds()).toBe(1)
  expect(getShown().isWaiting).toBe(true)
  isFree = false
  await seconds(300)
  expect(rounds()).toBe(1)
  isFree = true
  mocks.round.mockResolvedValue(
    results({ from: 'PC', isMuchGone: true, isReplaced: false })
  )
  await seconds(4)
  expect(rounds()).toBe(2)
  expect(getShown()).toMatchObject({
    isWaiting: false,
    news: { from: 'PC', isMuchGone: true, isReplaced: false },
  })
})

it('tells of all that was taken in, whichever database it was in', async () => {
  mocks.round.mockResolvedValue(
    new Map<Slot, SlotResult>([
      [1, { from: '', isMuchGone: false, isReplaced: false }],
      [2, { from: 'PC', isMuchGone: false, isReplaced: false }],
      [3, { from: 'Tablet', isMuchGone: false, isReplaced: true }],
    ])
  )
  await seconds(60)
  expect(getShown().news).toMatchObject({
    from: 'PC',
    isMuchGone: false,
    isReplaced: true,
  })
  showOff()
  mocks.round.mockResolvedValue(
    results({ from: '', isMuchGone: false, isReplaced: false })
  )
  await seconds(60)
  expect(getShown().news).toBeUndefined()
})

it('says so when one database fails, and tries again after a while', async () => {
  await seconds(60)
  const { syncedAt } = getShown()
  mocks.round.mockClear()
  mocks.round.mockResolvedValue(results('failed'))
  await seconds(60)
  expect(getShown()).toMatchObject({ problem: 'other', syncedAt })
  await seconds(29)
  expect(rounds()).toBe(1)
  await seconds(1)
  expect(rounds()).toBe(2)
  await seconds(59)
  expect(rounds()).toBe(2)
  mocks.round.mockResolvedValue(results())
  await seconds(1)
  expect(rounds()).toBe(3)
  expect(getShown().problem).toBeUndefined()
  await seconds(60)
  expect(rounds()).toBe(4)
})

it('ends in a tab where a newer version of the site took over', async () => {
  await mocks.storage!.stop()
  await seconds(600)
  showPage('hidden')
  showPage('visible')
  await seconds(60)
  expect(await driver.ask()).toBeUndefined()
  expect(rounds()).toBe(0)
})

it('asks a question once, not each minute', async () => {
  const question = { slot: 1 } as never
  mocks.round.mockResolvedValue(results({ question }))
  await seconds(60)
  expect(getShown().questions).toEqual([question])
  await seconds(300)
  expect(rounds()).toBe(1)
  mocks.round.mockResolvedValue(results())
  const choices = new Map([[1, 'both']]) as never
  await driver.ask(choices)
  expect(mocks.round.mock.calls[1][1]).toBe(choices)
  expect(getShown().questions).toEqual([])
  expect(onAsked.mock.calls.slice(-2)).toEqual([[true], [false]])
  await seconds(60)
  expect(rounds()).toBe(3)
})

it('tries again after a while when Drive has a problem, and at once when back online', async () => {
  mocks.round.mockRejectedValue(new DriveError('offline', ''))
  await seconds(60)
  expect(getShown().problem).toBe('offline')
  await seconds(30)
  expect(rounds()).toBe(2)
  await seconds(59)
  expect(rounds()).toBe(2)
  await seconds(1)
  expect(rounds()).toBe(3)
  mocks.round.mockResolvedValue(results())
  window.dispatchEvent(new Event('online'))
  await seconds(0)
  expect(rounds()).toBe(4)
  expect(getShown().problem).toBeUndefined()
})

it('says nothing of a file that was removed as it looked', async () => {
  mocks.round.mockRejectedValueOnce(new DriveError('missing', ''))
  await seconds(60)
  expect(getShown().problem).toBeUndefined()
  await seconds(3)
  expect(rounds()).toBe(2)
  expect(getShown().problem).toBeUndefined()
})

it('stops when the sign-in has ended', async () => {
  mocks.round.mockRejectedValue(new DriveError('signin', ''))
  await seconds(60)
  expect(onSignedOut).toHaveBeenCalledTimes(1)
  driver.stop()
  change('1')
  showPage('hidden')
  showPage('visible')
  await seconds(600)
  expect(rounds()).toBe(1)
})

it('shows a round only when it takes a while', async () => {
  let done: (all: unknown) => void = () => undefined
  mocks.round.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve
      })
  )
  await seconds(60)
  expect(getShown().isSyncing).toBe(false)
  await seconds(1)
  expect(getShown().isSyncing).toBe(true)
  done(results('sent'))
  await seconds(0)
  expect(getShown().isSyncing).toBe(false)
})
