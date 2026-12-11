/**
 * The sensitivity table's worker (`backgroundSensitivity`) never runs beside a KQM run's or pick's
 * busy workers (one more worker beside them ran the tab out of memory): it starts once they have
 * been idle a whole look, ending them first, and steps aside while they are busy again
 */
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
import type { SensitivityJob } from '../sensitivityJobs'

const pools = vi.hoisted(() => ({
  searchesBusy: false,
  buildersBusy: false,
  replaying: false,
  released: [] as string[],
}))
class FakeWorker {
  static made: FakeWorker[] = []
  posted: { jobs: unknown[] }[] = []
  terminated = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: unknown = null
  constructor() {
    FakeWorker.made.push(this)
    pools.released.push('worker')
  }
  postMessage(message: { jobs: unknown[] }) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  reply(data: unknown) {
    this.onmessage?.({ data })
  }
}

const args = {
  teamId: 'team',
  gender: 'F',
  teamOpt: {},
  subject: { kqm: {} },
} as unknown as Parameters<typeof backgroundSensitivity>[1]
const jobs = [0, 1, 2].map(
  (level) => ({ member: 'Zibai', level }) as unknown as SensitivityJob
)
const start = () => {
  const on = { base: vi.fn(), job: vi.fn(), end: vi.fn() }
  const stop = backgroundSensitivity(
    {} as Parameters<typeof backgroundSensitivity>[0],
    args,
    jobs,
    on
  )
  return { on, stop }
}

let backgroundSensitivity: typeof import('../sensitivityClient.js')['backgroundSensitivity']

beforeAll(async () => {
  vi.resetModules()
  vi.doMock('@genshin-optimizer/gi/solver', () => ({
    kqmWorkersBusy: () => pools.searchesBusy,
    releaseKqmWorkers: () => pools.released.push('searches'),
  }))
  vi.doMock('../kqmBuildPool', () => ({
    kqmBuildersBusy: () => pools.buildersBusy,
    releaseKqmBuilders: () => pools.released.push('builders'),
  }))
  vi.doMock('../kqmReplayClient', () => ({
    kqmReplaysBusy: () => pools.replaying,
  }))
  vi.doMock('@genshin-optimizer/engine/team', () => ({
    databaseSnapshot: () => ({ key: 'snapshot', dbIndex: 1, entries: [] }),
  }))
  ;({ backgroundSensitivity } = await import('../sensitivityClient.js'))
})

afterAll(() => {
  vi.doUnmock('@genshin-optimizer/gi/solver')
  vi.doUnmock('../kqmBuildPool')
  vi.doUnmock('../kqmReplayClient')
  vi.doUnmock('@genshin-optimizer/engine/team')
  vi.resetModules()
})

describe('the sensitivity worker beside a KQM run', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', FakeWorker)
    FakeWorker.made = []
    pools.searchesBusy = false
    pools.buildersBusy = false
    pools.replaying = false
    pools.released = []
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('starts once the run’s workers have been idle a whole look, after ending them', () => {
    const { stop } = start()
    expect(stop).toBeTypeOf('function')
    expect(FakeWorker.made).toHaveLength(0)
    vi.advanceTimersByTime(500)
    expect(FakeWorker.made).toHaveLength(1)
    expect(pools.released).toEqual(['searches', 'builders', 'worker'])
    expect(FakeWorker.made[0].posted[0].jobs).toEqual(jobs)
  })

  it('waits while builders, searches or a replay are busy', () => {
    pools.buildersBusy = true
    start()
    vi.advanceTimersByTime(5_000)
    pools.buildersBusy = false
    pools.searchesBusy = true
    vi.advanceTimersByTime(5_000)
    pools.searchesBusy = false
    pools.replaying = true
    vi.advanceTimersByTime(5_000)
    expect(FakeWorker.made).toHaveLength(0)
    pools.replaying = false
    vi.advanceTimersByTime(1_000)
    expect(FakeWorker.made).toHaveLength(1)
  })

  it('does not start in a moment between a pick’s steps', () => {
    pools.searchesBusy = true
    start()
    vi.advanceTimersByTime(500)
    pools.searchesBusy = false
    vi.advanceTimersByTime(500)
    pools.buildersBusy = true
    vi.advanceTimersByTime(500)
    expect(FakeWorker.made).toHaveLength(0)
  })

  it('steps aside while they are busy again, and goes on from the jobs left', () => {
    const { on } = start()
    vi.advanceTimersByTime(500)
    const first = FakeWorker.made[0]
    first.reply({ base: 100 })
    first.reply({ index: 0, totals: { a: 1 } })
    pools.buildersBusy = true
    vi.advanceTimersByTime(500)
    expect(first.terminated).toBe(true)
    first.reply({ index: 1, totals: { a: 2 } })
    expect(on.job).toHaveBeenCalledTimes(1)
    pools.buildersBusy = false
    vi.advanceTimersByTime(1_000)
    expect(FakeWorker.made).toHaveLength(2)
    const second = FakeWorker.made[1]
    expect(second.posted[0].jobs).toEqual(jobs.slice(1))
    second.reply({ base: 100 })
    second.reply({ index: 0, totals: { a: 2 } })
    second.reply({ index: 1, totals: { a: 3 } })
    second.reply({ done: true })
    expect(on.base).toHaveBeenCalledTimes(1)
    expect(on.job.mock.calls.map(([index]) => index)).toEqual([0, 1, 2])
    expect(on.end).toHaveBeenCalledWith(undefined)
    expect(second.terminated).toBe(true)
  })

  it('never starts when stopped while it waits', () => {
    pools.searchesBusy = true
    const { on, stop } = start()
    stop?.()
    pools.searchesBusy = false
    vi.advanceTimersByTime(10_000)
    expect(FakeWorker.made).toHaveLength(0)
    expect(on.end).not.toHaveBeenCalled()
  })

  it('reports an error when no worker can be made', () => {
    const { on } = start()
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('no workers')
        }
      }
    )
    vi.advanceTimersByTime(1_000)
    expect(on.end).toHaveBeenCalledTimes(1)
    expect(on.end.mock.calls[0][0]).toBeInstanceOf(Error)
  })
})
