/**
 * A KQM run's builders start only for the problems waiting, and stay while its searches go on: a
 * run that asked for its next problems after a minute of searching started every builder again
 * beside its busy search workers, and the renderer ran out of memory (Team 14's crash)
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
import type { KqmBuildCommand } from '../kqmBuildPool'

const searches = vi.hoisted(() => ({ busy: false }))
const snapshotSpy = vi.hoisted(() =>
  vi.fn(() => ({ key: 'snapshot', dbIndex: 1, entries: {} }))
)
class FakeWorker {
  static made: FakeWorker[] = []
  posted: KqmBuildCommand[] = []
  terminated = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: unknown = null
  constructor() {
    FakeWorker.made.push(this)
  }
  postMessage(message: KqmBuildCommand) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  /** Answers the build it was sent last */
  built() {
    const job = this.posted.findLast((m) => m.type === 'build')
    if (job?.type === 'build')
      this.onmessage?.({ data: { type: 'built', id: job.id, built: {} } })
  }
}

const live = () => FakeWorker.made.filter((w) => !w.terminated)
const settings = {} as Parameters<
  ReturnType<typeof kqmProblemBuilder>['build']
>[2]

let kqmProblemBuilder: typeof import('../kqmBuildPool.js')['kqmProblemBuilder']
let releaseKqmBuilders: typeof import('../kqmBuildPool.js')['releaseKqmBuilders']

beforeAll(async () => {
  vi.resetModules()
  vi.doMock('@genshin-optimizer/gi/solver', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@genshin-optimizer/gi/solver')>()),
    kqmWorkersBusy: () => searches.busy,
  }))
  vi.doMock('@genshin-optimizer/engine/team', () => ({
    databaseSnapshot: snapshotSpy,
  }))
  vi.doMock('../investment', () => ({ runInvestmentJob: vi.fn() }))
  vi.doMock('../kqmBuild', () => ({ buildKqmProblem: vi.fn() }))
  ;({ kqmProblemBuilder, releaseKqmBuilders } = await import(
    '../kqmBuildPool.js'
  ))
})

afterAll(() => {
  vi.doUnmock('@genshin-optimizer/gi/solver')
  vi.doUnmock('@genshin-optimizer/engine/team')
  vi.doUnmock('../investment')
  vi.doUnmock('../kqmBuild')
  vi.resetModules()
})

describe("a KQM run's builders", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('localStorage', { getItem: () => null })
    vi.stubGlobal('navigator', { hardwareConcurrency: 16, deviceMemory: 8 })
    FakeWorker.made = []
    snapshotSpy.mockClear()
    searches.busy = false
  })
  afterEach(() => {
    releaseKqmBuilders(0)
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('start one for one problem, and more only for the problems waiting', async () => {
    const builder = kqmProblemBuilder({} as never, () => false)
    const first = builder.build('team', 'F', settings)
    expect(live()).toHaveLength(1)
    expect(snapshotSpy).toHaveBeenCalledWith(expect.anything(), {
      teamId: 'team',
      artifacts: 'team',
      omitTeamAttacks: true,
    })
    live()[0].built()
    await first
    const many = [0, 1, 2, 3, 4, 5].map(() =>
      builder.build('team', 'F', settings)
    )
    expect(live()).toHaveLength(2)
    for (let i = 0; i < 3; i++) for (const worker of live()) worker.built()
    await Promise.all(many)
  })

  it('keeps a manual choice of four builders until searches are over', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '4' })
    const builder = kqmProblemBuilder({} as never, () => false)
    const many = [0, 1, 2, 3].map(() => builder.build('team', 'F', settings))
    for (const worker of live()) worker.built()
    await Promise.all(many)
    searches.busy = true
    vi.advanceTimersByTime(5 * 60_000)
    expect(live()).toHaveLength(4)
    const next = [0, 1, 2, 3].map(() => builder.build('team', 'F', settings))
    expect(FakeWorker.made).toHaveLength(4)
    for (const worker of live()) worker.built()
    await Promise.all(next)
    searches.busy = false
    vi.advanceTimersByTime(30_000)
    expect(live()).toHaveLength(0)
  })
})
