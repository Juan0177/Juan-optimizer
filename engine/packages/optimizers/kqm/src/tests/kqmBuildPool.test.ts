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
  onerror: ((e: { preventDefault?: () => void }) => void) | null = null
  constructor() {
    FakeWorker.made.push(this)
  }
  postMessage(message: KqmBuildCommand) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  play() {
    const message = this.posted.at(-1)
    if (message?.type !== 'play') throw Error('Expected a replay')
    return message
  }
  played(rotationTime = 1) {
    this.onmessage?.({
      data: { type: 'played', id: this.play().id, played: { rotationTime } },
    })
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

let createInvestmentRun: typeof import('../kqmBuildPool.js')['createInvestmentRun']
let pooledKqmReplay: typeof import('../kqmBuildPool.js')['pooledKqmReplay']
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
  vi.doMock('../investment', () => ({ investmentEvaluator: () => vi.fn() }))
  vi.doMock('../kqmBuild', () => ({ buildKqmProblem: vi.fn() }))
  ;({
    createInvestmentRun,
    kqmProblemBuilder,
    releaseKqmBuilders,
    pooledKqmReplay,
  } = await import('../kqmBuildPool.js'))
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

  const invest = () =>
    createInvestmentRun({} as never, {
      mode: 'kqm',
      teamId: 'team',
      gender: 'F',
      setup: {} as never,
      from: {},
      cons: {},
    })
  it('installs a single investment snapshot per run and retries lost context once', async () => {
    const run = invest()
    const first = run.evaluate({ cons: { Diluc: 1 } })
    const [worker] = live()
    const request = () => {
      const last = worker.posted.at(-1)
      if (last?.type !== 'invest') throw Error('Expected investment')
      return last
    }
    const answer = (type: 'invested' | 'missing') =>
      worker.onmessage?.({ data: { type, id: request().id } })
    expect(request().base?.teamId).toBe('team')
    answer('invested')
    await first
    const again = run.evaluate({ cons: { Diluc: 2 } })
    expect(request().base).toBeUndefined()
    expect(request().changes.cons).toEqual({ Diluc: 2 })
    answer('missing')
    expect(request().base?.teamId).toBe('team')
    answer('invested')
    await again
    expect(snapshotSpy).toHaveBeenCalledTimes(1)
    run.close()
    expect(worker.posted.at(-1)?.type).toBe('releaseInvestment')
  })
  it('cancels active and queued investment work without disturbing other runs', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '2' })
    const a = invest()
    const b = invest()
    const changes = { cons: { Diluc: 1 } }
    const first = a.evaluate(changes)
    const kept = b.evaluate(changes)
    const waiting = a.evaluate(changes)
    const [stale, busy] = live()
    const reply = (w: FakeWorker) => {
      const req = w.posted.at(-1)
      if (req?.type !== 'invest') throw Error('Expected investment')
      w.onmessage?.({
        data: { type: 'invested', id: req.id, result: { team: 100 } },
      })
    }
    a.close()
    a.close()
    expect(
      (await Promise.allSettled([first, waiting, a.evaluate(changes)])).map(
        (r) => r.status
      )
    ).toEqual(['rejected', 'rejected', 'rejected'])
    expect(stale.terminated).toBe(true)
    expect(busy.terminated).toBe(false)
    reply(stale)
    reply(busy)
    expect((await kept)?.team).toBe(100)
    b.close()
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

  const setup = { teamId: 'team' } as Parameters<typeof pooledKqmReplay>[1]
  const player = () =>
    pooledKqmReplay({} as never, setup, () => ({
      attacks: {},
      rotationTime: 5,
    }))
  const input = {} as Parameters<
    NonNullable<ReturnType<typeof player>>['replay']
  >[0]
  it('respects a single builder and low device memory', () => {
    vi.stubGlobal('localStorage', { getItem: () => '1' })
    expect(player()).toBeUndefined()
    vi.stubGlobal('localStorage', { getItem: () => '4' })
    vi.stubGlobal('navigator', { hardwareConcurrency: 16, deviceMemory: 2 })
    expect(player()).toBeUndefined()
    expect(live()).toHaveLength(0)
  })
  it('shares one snapshot with builds, resends changed setups and retries a missing copy', async () => {
    const a = player()!
    const b = player()!
    const first = a.replay(input)
    const [worker] = live()
    expect(worker.play().setup).toBe(setup)
    const runId = worker.play().runId
    worker.played()
    await first
    const build = kqmProblemBuilder({} as never, () => false).build(
      'team',
      'F',
      settings
    )
    worker.built()
    await build
    const again = a.replay(input)
    expect(worker.play().setup).toBeUndefined()
    expect(worker.posted.filter((m) => m.type === 'data')).toHaveLength(1)
    worker.onmessage?.({ data: { type: 'missing', id: worker.play().id } })
    expect(worker.play().setup).toBe(setup)
    expect(worker.posted.filter((m) => m.type === 'data')).toHaveLength(2)
    worker.played()
    await again
    const other = b.replay(input)
    expect(worker.play().runId).not.toBe(runId)
    expect(worker.play().setup).toBe(setup)
    worker.played(2)
    expect((await other)?.rotationTime).toBe(2)
    const back = a.replay(input)
    expect(worker.play().setup).toBe(setup)
    worker.played()
    await back
    expect((await a.replay({ ...input, onPlay() {} }))?.rotationTime).toBe(5)
    a.close()
    b.close()
  })
  it('cancels only its queued and running plays and ignores late replies', async () => {
    const a = player()!
    const b = player()!
    const one = a.replay(input)
    const kept = b.replay(input)
    const two = a.replay(input)
    const next = b.replay(input)
    const [cancelled, busy] = live()
    expect(live()).toHaveLength(2)
    a.close()
    a.close()
    const results = await Promise.allSettled([one, two, a.replay(input)])
    expect(results.map((r) => r.status)).toEqual([
      'rejected',
      'rejected',
      'rejected',
    ])
    expect(cancelled.terminated).toBe(true)
    expect(busy.terminated).toBe(false)
    cancelled.played()
    cancelled.onerror?.({})
    const replacement = live()[1]
    replacement.onmessage?.({
      data: { type: 'played', id: cancelled.play().id },
    })
    replacement.played(3)
    busy.played(2)
    expect((await next)?.rotationTime).toBe(3)
    expect((await kept)?.rotationTime).toBe(2)
    b.close()
  })
  it('reports replay errors and uses the page if the worker repeatedly loses its data', async () => {
    vi.stubGlobal('document', { visibilityState: 'hidden' })
    const a = player()!
    const first = a.replay(input)
    const [worker] = live()
    worker.onmessage?.({
      data: { type: 'error', id: worker.play().id, message: 'invalid text' },
    })
    await expect(first).rejects.toThrow('invalid text')
    const again = a.replay(input)
    expect(worker.play().setup).toBe(setup)
    for (let i = 0; i < 2; i++)
      worker.onmessage?.({ data: { type: 'missing', id: worker.play().id } })
    expect((await again)?.rotationTime).toBe(5)
    a.close()
  })
  it('continues dispatching if a queued input cannot be cloned', async () => {
    vi.stubGlobal('document', { visibilityState: 'hidden' })
    const a = player()!
    const requests = Array.from({ length: 5 }, () => a.replay(input))
    const [first, second] = live()
    for (const worker of [first, second]) {
      vi.spyOn(worker, 'postMessage').mockImplementationOnce(() => {
        throw new Error('cannot clone')
      })
      worker.played(2)
    }
    first.played(3)
    expect((await Promise.all(requests)).map((r) => r?.rotationTime)).toEqual([
      2, 2, 5, 3, 5,
    ])
    a.close()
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
