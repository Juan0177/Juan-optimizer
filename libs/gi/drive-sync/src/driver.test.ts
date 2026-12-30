import { DBCachedStorage } from '@genshin-optimizer/common/database'
import { DriveError } from './drive'
import { Driver } from './driver'
import { getShown, showOff } from './shown'
import type { Env, SlotResult } from './sync'
import type { RunsLeft } from './syncRuns'
import type { Slot } from './versions'

const mocks = vi.hoisted(() => ({
  round: vi.fn(),
  runs: vi.fn(),
  hasNews: vi.fn(),
  isUsed: true,
  storage: undefined as DBCachedStorage | undefined,
}))
vi.mock('@genshin-optimizer/common/database', async (original) => ({
  ...(await original<object>()),
  getAppStorage: () => mocks.storage,
}))
vi.mock('./sync', () => ({ syncAll: mocks.round }))
vi.mock('./syncRuns', () => ({ syncRuns: mocks.runs }))
vi.mock('./inUse', () => ({
  followInput: () => () => undefined,
  wasUsed: () => mocks.isUsed,
}))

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
/** What a round left of what runs found */
const left = (more: Partial<RunsLeft> = {}): RunsLeft => ({
  hasMore: false,
  isWaiting: false,
  ...more,
})
/** The results that the last round knew of */
let known: Map<string, number>
let isFree: boolean
let isOtherTabBusy: boolean
let driver: Driver
const onSignedOut = vi.fn()
const onAsked = vi.fn()

/** What is in the database now, and what the last round left */
let texts: Map<string, string>
const change = (value: string, key = 'artifact_1') => {
  texts = new Map([...texts, [key, value]])
  mocks.storage!.setString(key, value)
}
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000)
const rounds = () => mocks.round.mock.calls.length
const asks = () => mocks.hasNews.mock.calls.length
/** Another device saves something: found when it is asked for next */
const somethingComes = () => mocks.hasNews.mockResolvedValueOnce(true)
const nextRound = async () => {
  somethingComes()
  await seconds(5)
}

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
  known = new Map()
  const env = {
    recent,
    runs: { known },
    drive: { hasNews: mocks.hasNews },
    device: {
      activeSlot: () => 1,
      read: (slot: Slot) => (slot === 1 ? { texts } : { texts, copy: '' }),
      isFree: async () => isFree,
      stored: (key: string) => mocks.storage!.getString(key),
    },
  } as unknown as Env
  mocks.round.mockReset().mockImplementation(async () => {
    recent.set(1, { before: texts } as never)
    return results()
  })
  mocks.runs.mockReset().mockResolvedValue(left())
  mocks.hasNews.mockReset().mockResolvedValue(false)
  mocks.isUsed = true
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

describe('while the page is shown', () => {
  it('asks for news every few seconds, and has a round when there are some', async () => {
    await seconds(60)
    expect(asks()).toBe(12)
    expect(rounds()).toBe(0)
    somethingComes()
    await seconds(4)
    expect(rounds()).toBe(0)
    await seconds(1)
    expect(rounds()).toBe(1)
    mocks.hasNews.mockClear()
    await seconds(60)
    expect(asks()).toBe(12)
    expect(rounds()).toBe(1)
  })

  it('says how long all has been up to date, by the news it asked for too', async () => {
    const { syncedAt } = getShown()
    await seconds(59)
    expect(getShown().syncedAt).toBe(syncedAt)
    await seconds(1)
    expect(getShown().syncedAt).toBe(Date.now())
  })

  it('has a round now and then without news', async () => {
    await seconds(299)
    expect(rounds()).toBe(0)
    await seconds(1)
    expect(rounds()).toBe(1)
  })

  it('has one each minute where Drive does not say whether there are any', async () => {
    mocks.hasNews.mockRejectedValue(new DriveError('busy', ''))
    await seconds(59)
    expect(asks()).toBe(1)
    expect(rounds()).toBe(0)
    await seconds(1)
    expect(rounds()).toBe(1)
    expect(getShown().problem).toBeUndefined()
    await seconds(60)
    expect(rounds()).toBe(2)
    expect(asks()).toBe(2)
  })

  it('asks less often where nobody uses it, until something comes in', async () => {
    mocks.isUsed = false
    await seconds(599)
    mocks.hasNews.mockClear()
    await seconds(120)
    expect(asks()).toBeLessThanOrEqual(7)
    somethingComes()
    mocks.round.mockResolvedValueOnce(
      results({ from: 'PC', isMuchGone: false, isReplaced: false })
    )
    await seconds(20)
    mocks.hasNews.mockClear()
    await seconds(60)
    expect(asks()).toBeGreaterThanOrEqual(11)
  })

  it('takes no answer from before a round that went on meanwhile', async () => {
    let answer: (hasNews: boolean) => void = () => undefined
    mocks.hasNews.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve
        })
    )
    await seconds(5)
    await driver.ask()
    answer(true)
    await seconds(4)
    expect(rounds()).toBe(1)
  })
})

it('asks nothing out of sight, and has a round as it is shown again', async () => {
  showPage('hidden')
  await seconds(600)
  expect(asks()).toBe(0)
  expect(rounds()).toBe(1)
  showPage('visible')
  await seconds(0)
  expect(rounds()).toBe(2)
  // (just looked)
  showPage('hidden')
  showPage('visible')
  await seconds(4)
  expect(rounds()).toBe(2)
  await seconds(1)
  expect(asks()).toBe(1)
})

describe('a change', () => {
  it('is saved after a pause, but does not wait for one too long', async () => {
    change('1')
    await seconds(2)
    change('2')
    await seconds(2)
    expect(rounds()).toBe(0)
    await seconds(1)
    expect(rounds()).toBe(1)
    for (let i = 0; i < 7; i++) {
      change(`a${i}`)
      await seconds(2)
    }
    expect(rounds()).toBe(1)
    change('b')
    await seconds(1)
    expect(rounds()).toBe(2)
  })

  it('is none where only the pages of a team filled something in', async () => {
    const team = { lastEdit: 1, rotationDocuments: { kqm: { Text: 'E' } } }
    change(JSON.stringify(team), 'team_1')
    await seconds(3)
    expect(rounds()).toBe(1)
    const played = { ...team, teamOpt: { attacks: {} } }
    change(JSON.stringify(played), 'team_1')
    await seconds(20)
    expect(rounds()).toBe(1)
    change(JSON.stringify({ ...played, lastEdit: 2 }), 'team_1')
    await seconds(3)
    expect(rounds()).toBe(2)
  })

  it('leaves a slow line some time for other things', async () => {
    mocks.round.mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(resolve, 10_000, results()))
    )
    change('1')
    await seconds(4)
    change('2')
    await seconds(9)
    expect(rounds()).toBe(1)
    await seconds(19)
    expect(rounds()).toBe(1)
    await seconds(1)
    expect(rounds()).toBe(2)
  })

  it('is saved at once when the page goes out of sight', async () => {
    change('1')
    await seconds(1)
    showPage('hidden')
    await seconds(0)
    expect(rounds()).toBe(1)
  })

  it('is none where a save changed none of the data', async () => {
    mocks.storage!.setString('display_weapon', '{}')
    await seconds(60)
    expect(rounds()).toBe(0)
  })
})

describe('what runs found', () => {
  const find = (changedAt: number) => {
    const run = { savedAt: 1, changedAt, summary: { members: ['HuTao'] } }
    const runs = JSON.stringify({ runs: { team_1: run } })
    mocks.storage!.setString('teamOptResults', runs)
  }

  it('is a change where the last round knew of another result, or of none', async () => {
    find(5)
    await seconds(3)
    expect(rounds()).toBe(1)
    known.set('teamOpt team_1 HuTao', 5)
    mocks.storage!.setString('teamOptRun_team_1', '{}')
    await seconds(20)
    expect(rounds()).toBe(1)
    find(6)
    await seconds(3)
    expect(rounds()).toBe(2)
  })

  it('comes after the databases, and what the player asked for does not wait for it', async () => {
    let done: (left: RunsLeft) => void = () => undefined
    mocks.runs.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          done = resolve
        })
    )
    const databases = results('sent')
    mocks.round.mockResolvedValueOnce(databases)
    const asked = driver.ask()
    expect(await asked).toBe(databases)
    await seconds(0)
    expect(mocks.runs.mock.lastCall?.[1]).toBe(databases)
    expect(onAsked.mock.calls.slice(-2)).toEqual([[true], [false]])
    expect(getShown()).toMatchObject({ isSyncing: true, syncedAt: Date.now() })
    // (nor does another round begin meanwhile)
    somethingComes()
    await seconds(8)
    expect(rounds()).toBe(1)
    done(left())
    await seconds(0)
    expect(getShown().isSyncing).toBe(false)
    await seconds(1)
    expect(rounds()).toBe(2)
  })

  it('is gone on with soon where there was more than a round has time for', async () => {
    mocks.runs.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(resolve, 8000, left({ hasMore: true }))
        )
    )
    await nextRound()
    await seconds(8 + 2)
    expect(rounds()).toBe(1)
    await seconds(1)
    expect(rounds()).toBe(2)
    await seconds(60)
    expect(rounds()).toBe(2)
  })

  it('is taken in once the player is not in the middle of something', async () => {
    isFree = false
    mocks.runs.mockResolvedValueOnce(left({ isWaiting: true }))
    await nextRound()
    await seconds(60)
    expect(rounds()).toBe(1)
    isFree = true
    await seconds(1)
    expect(rounds()).toBe(2)
  })

  it('is tried again after a while where Drive has a problem', async () => {
    mocks.runs.mockRejectedValueOnce(new DriveError('full', ''))
    await nextRound()
    expect(getShown().problem).toBe('full')
    await seconds(29)
    expect(rounds()).toBe(1)
    await seconds(1)
    expect(rounds()).toBe(2)
    expect(getShown().problem).toBeUndefined()
  })

  it('leaves the databases in order where it fails', async () => {
    const log = vi.spyOn(console, 'error').mockReturnValue()
    mocks.runs.mockRejectedValue(new Error('No result'))
    await nextRound()
    expect(log).toHaveBeenCalledTimes(1)
    expect(getShown()).toMatchObject({
      problem: undefined,
      syncedAt: Date.now(),
    })
    await nextRound()
    expect(rounds()).toBe(2)
  })

  it('is left alone once the sign-in has ended', async () => {
    mocks.runs.mockRejectedValueOnce(new DriveError('signin', ''))
    await nextRound()
    expect(onSignedOut).toHaveBeenCalledTimes(1)
  })
})

it('leaves the round to another tab that has one', async () => {
  isOtherTabBusy = true
  await nextRound()
  expect(rounds()).toBe(0)
  isOtherTabBusy = false
  await seconds(3)
  expect(rounds()).toBe(1)
})

it('waits for a moment to take in what another device did, asking Drive nothing', async () => {
  mocks.round.mockResolvedValue(results('waiting'))
  await nextRound()
  expect(rounds()).toBe(1)
  expect(getShown().isWaiting).toBe(true)
  isFree = false
  mocks.hasNews.mockClear()
  await seconds(300)
  expect(rounds()).toBe(1)
  expect(asks()).toBe(0)
  isFree = true
  mocks.round.mockResolvedValue(
    results({ from: 'PC', isMuchGone: true, isReplaced: false })
  )
  await seconds(1)
  expect(rounds()).toBe(2)
  expect(getShown()).toMatchObject({
    isWaiting: false,
    news: { from: 'PC', isMuchGone: true, isReplaced: false },
  })
})

describe('what was taken in', () => {
  it('is told of, whichever database it was in', async () => {
    mocks.round.mockResolvedValue(
      new Map<Slot, SlotResult>([
        [1, { from: '', isMuchGone: false, isReplaced: false }],
        [2, { from: 'PC', isMuchGone: false, isReplaced: false }],
        [3, { from: 'Tablet', isMuchGone: false, isReplaced: true }],
      ])
    )
    await nextRound()
    expect(getShown().news).toMatchObject({
      from: 'PC',
      isMuchGone: false,
      isReplaced: true,
    })
    showOff()
    mocks.round.mockResolvedValue(
      results({ from: '', isMuchGone: false, isReplaced: false })
    )
    await nextRound()
    expect(getShown().news).toBeUndefined()
  })

  it('is told of once where one change comes after the other', async () => {
    const from = (from: string, isReplaced = false) =>
      mocks.round.mockResolvedValue(
        results({ from, isMuchGone: false, isReplaced })
      )
    from('PC')
    await nextRound()
    const { news } = getShown()
    for (let i = 0; i < 20; i++) await nextRound()
    expect(getShown().news).toBe(news)
    for (let i = 0; i < 4; i++) await nextRound()
    expect(getShown().news).not.toBe(news)
    from('PC', true)
    await nextRound()
    expect(getShown().news).toMatchObject({ isReplaced: true })
    from('Tablet')
    await nextRound()
    expect(getShown().news).toMatchObject({ from: 'Tablet' })
  })
})

it('says so when one database fails, and tries again after a while', async () => {
  const { syncedAt } = getShown()
  mocks.round.mockResolvedValue(results('failed'))
  await nextRound()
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
  await nextRound()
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

describe('what the player answered', () => {
  const question = { slot: 1 } as never
  const answered = () =>
    mocks.round.mock.calls.map(([, choices]) => Object.fromEntries(choices))
  beforeEach(async () => {
    mocks.round.mockResolvedValue(results({ question }))
    await nextRound()
    expect(getShown().questions).toEqual([question])
    mocks.round.mockClear()
  })

  it('is asked once, while the other databases go on', async () => {
    await seconds(60)
    expect(asks()).toBeGreaterThan(10)
    mocks.round.mockResolvedValue(results())
    await driver.ask(new Map([[1, 'both']]))
    expect(getShown().questions).toEqual([])
    expect(onAsked.mock.calls.slice(-2)).toEqual([[true], [false]])
    await nextRound()
    expect(answered()).toEqual([{ 1: 'both' }, {}])
  })

  it('is done by a later round where this one can’t', async () => {
    mocks.round.mockRejectedValueOnce(new DriveError('offline', ''))
    expect(await driver.ask(new Map([[1, 'device']]))).toBeUndefined()
    mocks.round.mockResolvedValueOnce(results('waiting'))
    await seconds(30)
    mocks.round.mockResolvedValue(results())
    await seconds(1)
    await nextRound()
    expect(answered()).toEqual([
      { 1: 'device' },
      { 1: 'device' },
      { 1: 'device' },
      {},
    ])
  })

  it('is not asked again where its database fails', async () => {
    mocks.round.mockResolvedValue(results('failed'))
    await driver.ask(new Map([[1, 'drive']]))
    expect(getShown()).toMatchObject({ questions: [], problem: 'other' })
    mocks.round.mockResolvedValue(results())
    await seconds(30)
    await nextRound()
    expect(answered()).toEqual([{ 1: 'drive' }, { 1: 'drive' }, {}])
  })

  it('is for the next round where one is going on', async () => {
    mocks.round.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(resolve, 5000, results({ question }))
        )
    )
    await nextRound()
    const done = driver.ask(new Map([[1, 'drive']]))
    mocks.round.mockResolvedValue(results())
    await seconds(5)
    await done
    expect(answered()).toEqual([{}, { 1: 'drive' }])
  })
})

it('tries again after a while when Drive has a problem, and at once when back online', async () => {
  mocks.round.mockRejectedValue(new DriveError('offline', ''))
  await nextRound()
  expect(getShown().problem).toBe('offline')
  // (nor does it look for news then, which would put that off)
  showPage('hidden')
  showPage('visible')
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
  await nextRound()
  expect(getShown().problem).toBeUndefined()
  await seconds(3)
  expect(rounds()).toBe(2)
  expect(getShown().problem).toBeUndefined()
})

it('stops when the sign-in has ended', async () => {
  mocks.round.mockRejectedValue(new DriveError('signin', ''))
  await nextRound()
  expect(onSignedOut).toHaveBeenCalledTimes(1)
  driver.stop()
  mocks.hasNews.mockClear()
  change('1')
  showPage('hidden')
  showPage('visible')
  await seconds(600)
  expect(rounds()).toBe(1)
  expect(asks()).toBe(0)
})

it('shows a round only when it takes a while', async () => {
  let done: (all: unknown) => void = () => undefined
  mocks.round.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve
      })
  )
  await nextRound()
  expect(getShown().isSyncing).toBe(false)
  await seconds(1)
  expect(getShown().isSyncing).toBe(true)
  done(results('sent'))
  await seconds(0)
  expect(getShown().isSyncing).toBe(false)
})
