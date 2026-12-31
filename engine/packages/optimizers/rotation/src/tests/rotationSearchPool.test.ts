import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type {
  RotationSearchCommand,
  RotationSearchPool,
  RotationSearchReply,
} from '../rotationSearchPool'
import type { RotationSearchSetup } from '../rotationSearchScore'

const kqm = vi.hoisted(() => ({
  isRunning: false,
  followers: new Set<() => void>(),
}))
vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  isKqmRunning: () => kqm.isRunning,
  followKqmRuns: (listener: () => void) => {
    kqm.followers.add(listener)
    return () => kqm.followers.delete(listener)
  },
}))

const tabs = vi.hoisted(() => ({
  isShared: false,
  runs: 0,
  followers: new Set<() => void>(),
}))
vi.mock('@genshin-optimizer/common/util', async (original) => ({
  ...(await original<object>()),
  isMemoryShared: () => tabs.isShared,
  followSharedMemory: (follower: () => void) => {
    tabs.followers.add(follower)
    return () => tabs.followers.delete(follower)
  },
  beginLargeRun: () => {
    tabs.runs++
    return () => tabs.runs--
  },
}))

// (tests share their workers' modules: a pool loaded by an earlier file would not have the mock)
let m: typeof import('../rotationSearchPool')
beforeAll(async () => {
  vi.resetModules()
  m = await import('../rotationSearchPool.js')
})
afterAll(() => vi.resetModules())

/** A worker whose plays end when the test says so */
class HeldWorker {
  static made: HeldWorker[] = []
  onmessage?: (event: { data: RotationSearchReply }) => void
  onerror?: (event: { message: string; preventDefault(): void }) => void
  onmessageerror?: () => void
  plays: Extract<RotationSearchCommand, { type: 'play' }>[] = []
  terminated = false
  constructor() {
    HeldWorker.made.push(this)
  }
  postMessage(command: RotationSearchCommand) {
    if (command.type === 'play') this.plays.push(command)
  }
  terminate() {
    this.terminated = true
  }
  /** The play it is at ends */
  end() {
    const { id, plays } = this.plays.shift()!
    const scores = plays.map(({ text }) => ({
      dps: Number(text),
      time: 20,
      er: {},
      warnings: [],
    }))
    this.onmessage?.({ data: { type: 'played', id, scores } })
  }
}

const setup = { teamId: 'team' } as unknown as RotationSearchSetup
const alive = () => HeldWorker.made.filter((w) => !w.terminated)
const busy = () => alive().filter((w) => w.plays.length)
let pool: RotationSearchPool

beforeEach(() => {
  HeldWorker.made = []
  vi.stubGlobal('Worker', HeldWorker)
  pool = m.rotationSearchPool(new ArtCharDatabase(1, new SandboxStorage()), 3)
})
afterEach(() => {
  pool.release()
  vi.unstubAllGlobals()
})

/** Plays so many rotations; the DPS of those that ended, in that order */
function play(count: number) {
  const player = pool.player(setup)
  const ended: number[] = []
  for (let i = 1; i <= count; i++)
    void player
      .play({ text: String(i) })
      .then((score) => ended.push(score?.dps ?? 0))
  return ended
}

describe('the threads a rotation search plays with', () => {
  it('leaves some to other work while it is asked to, and takes them back', async () => {
    const ended = play(6)
    expect(busy()).toHaveLength(3)
    pool.limit(1)
    expect(pool.threads()).toBe(1)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toHaveLength(3))
    expect(busy()).toHaveLength(1)
    pool.limit()
    expect(busy()).toHaveLength(3)
    expect(alive()).toHaveLength(3)
  })

  it('waits at none, its workers ended if they are to let go of their memory', async () => {
    const ended = play(5)
    pool.limit(0, true)
    // (what they are at is played to its end)
    expect(busy()).toHaveLength(3)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toEqual([1, 2, 3]))
    expect(alive()).toHaveLength(0)
    pool.limit()
    expect(busy()).toHaveLength(2)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toEqual([1, 2, 3, 4, 5]))
  })

  it('leaves two thirds to a KQM run or another search, and takes them back', async () => {
    const ended = play(9)
    expect(busy()).toHaveLength(3)
    kqm.isRunning = true
    for (const tell of kqm.followers) tell()
    expect(pool.threads()).toBe(1)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toHaveLength(3))
    expect(alive()).toHaveLength(1)
    // (what the search itself asks for meanwhile gives it no more)
    pool.limit()
    expect(alive()).toHaveLength(1)
    kqm.isRunning = false
    for (const tell of kqm.followers) tell()
    expect(busy()).toHaveLength(3)

    const other = m.rotationSearchPool(
      new ArtCharDatabase(1, new SandboxStorage()),
      3
    )
    expect([pool.threads(), other.threads()]).toEqual([1, 1])
    other.release()
    expect(pool.threads()).toBe(3)
    expect(kqm.followers.size).toBe(1)
  })

  it('leaves two thirds to a run of another tab in its process, and takes them back', async () => {
    const ended = play(9)
    expect(tabs.runs).toBe(1)
    tabs.isShared = true
    for (const tell of tabs.followers) tell()
    expect(pool.threads()).toBe(1)
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended).toHaveLength(3))
    expect(alive()).toHaveLength(1)
    tabs.isShared = false
    for (const tell of tabs.followers) tell()
    expect(busy()).toHaveLength(3)
    pool.release()
    expect([tabs.runs, tabs.followers.size]).toEqual([0, 0])
  })

  it('goes on with the others when a worker fails, and here when all of them did', async () => {
    const ended = play(3)
    const fail = () =>
      busy()[0].onerror?.({
        message: 'It broke',
        preventDefault: () => undefined,
      })
    fail()
    expect(HeldWorker.made).toHaveLength(4)
    expect(busy()).toHaveLength(3)
    // (each has one replacement; the rotations can't be played here: this team is made up)
    for (let i = 0; i < 5; i++) fail()
    expect(alive()).toHaveLength(0)
    await vi.waitFor(() => expect(ended).toEqual([0, 0, 0]))
  })

  it('gives the rotations of a worker whose answer can’t be read to another', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const ended = play(3)
    busy()[0].onmessageerror?.()
    expect(warn).toHaveBeenCalledOnce()
    for (const worker of busy()) worker.end()
    await vi.waitFor(() => expect(ended.sort()).toEqual([1, 2, 3]))
    warn.mockRestore()
  })

  describe('when the memory runs out', () => {
    const device = new Map<string, string>()
    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => device.get(key) ?? null,
        setItem: (key: string, value: string) => device.set(key, value),
      })
      pool.release()
      HeldWorker.made = []
      pool = m.rotationSearchPool(
        new ArtCharDatabase(1, new SandboxStorage()),
        8
      )
    })
    afterEach(() => {
      device.clear()
      vi.restoreAllMocks()
    })
    const fill = (worker: HeldWorker) =>
      worker.onerror?.({
        message: 'uncaught exception: out of memory',
        preventDefault: () => undefined,
      })
    const endAll = async () => {
      while (busy().length) for (const worker of busy()) worker.end()
      await new Promise((resolve) => setTimeout(resolve))
    }

    it('goes on with half of them, and none is started instead', async () => {
      const ended = play(20)
      expect(busy()).toHaveLength(8)
      fill(busy()[0])
      expect(pool.threads()).toBe(4)
      // (what the others are at is played to its end)
      expect(alive()).toHaveLength(7)
      for (const worker of busy()) worker.end()
      expect(alive()).toHaveLength(4)
      await endAll()
      expect(ended.sort((a, b) => a - b)).toEqual(
        Array.from({ length: 20 }, (_, i) => i + 1)
      )
      expect(HeldWorker.made).toHaveLength(8)
      pool.limit()
      expect(pool.threads()).toBe(4)
    })

    it('takes several that fail at once for one time', async () => {
      const ended = play(12)
      for (const worker of busy().slice(0, 4)) fill(worker)
      expect(pool.threads()).toBe(4)
      expect(alive()).toHaveLength(4)
      fill(busy()[0])
      expect(pool.threads()).toBe(2)
      await endAll()
      expect(ended).toHaveLength(12)
      expect(ended).not.toContain(0)
      expect(HeldWorker.made).toHaveLength(8)
    })

    it('starts a single one again, and plays here once that never helps', async () => {
      const ended = play(1)
      while (alive().length) fill(alive()[0])
      expect(HeldWorker.made.length).toBeGreaterThan(8)
      expect(HeldWorker.made.length).toBeLessThanOrEqual(16)
      await vi.waitFor(() => expect(ended).toEqual([0]))
      expect(pool.spare()).toBe(false)
    })

    it('ends those left over while others work', () => {
      play(8)
      expect(pool.spare()).toBe(true)
      pool.limit(1)
      for (const worker of busy()) worker.end()
      expect(alive()).toHaveLength(1)
    })

    it('goes on with the others where one can’t be sent a rotation', async () => {
      const { postMessage } = HeldWorker.prototype
      let sent = 0
      vi.spyOn(HeldWorker.prototype, 'postMessage').mockImplementation(
        function (this: HeldWorker, command) {
          if (command.type === 'play' && ++sent === 3)
            throw new Error('out of memory')
          postMessage.call(this, command)
        }
      )
      const ended = play(6)
      await endAll()
      expect(ended.sort()).toEqual([1, 2, 3, 4, 5, 6])
      expect(pool.threads()).toBe(4)
    })

    it('the next searches here have fewer from the start', () => {
      vi.stubGlobal('navigator', { hardwareConcurrency: 12 })
      expect(m.rotationSearchThreads()).toBe(8)
      play(1)
      fill(busy()[0])
      expect(m.rotationSearchThreads()).toBe(3)
    })
  })

  describe('when their file does not load', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    /** The connection is lost for so long: every worker there is fails, as those made meanwhile */
    const lose = async (ms: number) => {
      for (let at = 0; at < ms; at += 100) {
        for (const worker of alive())
          worker.onerror?.({ message: '', preventDefault: () => undefined })
        await vi.advanceTimersByTimeAsync(100)
      }
    }

    it('plays here soon, and with them again once it loads', async () => {
      const ended = play(3)
      await lose(6000)
      // (each asked for three times: no replacements)
      expect(HeldWorker.made).toHaveLength(9)
      expect(ended).toEqual([0, 0, 0])
      expect(pool.threads()).toBe(1)

      await lose(20_000)
      expect(alive().length).toBeLessThanOrEqual(1)
      await vi.advanceTimersByTimeAsync(10_000)
      const [first, ...others] = alive()
      expect(others).toHaveLength(0)
      expect(first.plays).toHaveLength(1)
      first.end()
      expect(pool.threads()).toBe(3)
      const later = play(3)
      expect(busy()).toHaveLength(3)
      for (const worker of busy()) worker.end()
      await vi.advanceTimersByTimeAsync(0)
      expect(later).toEqual([1, 2, 3])
    })

    it('has them all again when only some did not', async () => {
      const ended = play(6)
      const [first, second, third] = alive()
      first.end()
      second.end()
      third.onerror?.({ message: '', preventDefault: () => undefined })
      for (const wait of [1000, 4000]) {
        await vi.advanceTimersByTimeAsync(wait)
        alive()
          .at(-1)
          ?.onerror?.({ message: '', preventDefault: () => undefined })
      }
      expect(alive()).toEqual([first, second])
      expect(pool.threads()).toBe(2)
      await vi.advanceTimersByTimeAsync(5000)
      alive()[2].end()
      expect(pool.threads()).toBe(3)
      while (busy().length) for (const worker of busy()) worker.end()
      await vi.advanceTimersByTimeAsync(0)
      expect(ended.sort()).toEqual([1, 2, 3, 4, 5, 6])
      await vi.advanceTimersByTimeAsync(60_000)
      expect(alive()).toHaveLength(3)
    })

    it('asks no more once the search is over, and says once that they never came', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      play(3)
      await lose(6000)
      expect(warn).not.toHaveBeenCalled()
      pool.release()
      expect(warn).toHaveBeenCalledTimes(1)
      const made = HeldWorker.made.length
      await vi.advanceTimersByTimeAsync(60_000)
      expect(HeldWorker.made).toHaveLength(made)
      expect(alive()).toHaveLength(0)
      warn.mockRestore()
    })
  })
})

it.each([
  { cores: 28, memory: 32, threads: 8 },
  { cores: 8, memory: 16, threads: 7 },
  // (it may have 8 GB)
  { cores: 8, memory: 8, threads: 5 },
  { cores: 8, memory: undefined, threads: 5 },
  // (older browsers say 8 of any more)
  { cores: 16, memory: 8, threads: 8 },
  { cores: 8, memory: 4, threads: 3 },
  { cores: 4, memory: 2, threads: 1 },
])('a search takes $threads threads with $cores cores and $memory GB', ({
  cores,
  memory,
  threads,
}) => {
  vi.stubGlobal('navigator', {
    hardwareConcurrency: cores,
    deviceMemory: memory,
  })
  expect(m.rotationSearchThreads()).toBe(threads)
})

it('plays in 3 threads in Safari, which doesn’t say how little a page may take', () => {
  vi.stubGlobal('navigator', {
    hardwareConcurrency: 8,
    userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15',
  })
  expect(m.rotationSearchThreads()).toBe(3)
})
