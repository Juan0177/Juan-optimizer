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
type Listener = ((event: { data: unknown }) => void) | null
class FakeWorker {
  static made: FakeWorker[] = []
  /** Whether a new one has loaded at once */
  static quick = true
  posted: KqmBuildCommand[] = []
  terminated = false
  private listener: Listener = null
  get onmessage(): Listener {
    return this.listener
  }
  set onmessage(listener: Listener) {
    this.listener = listener
    if (FakeWorker.quick) this.loaded()
  }
  loaded() {
    this.listener?.({ data: { type: 'ready' } })
  }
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
  private answered = new Set<KqmBuildCommand>()
  waiting() {
    return this.posted.filter(
      (m) => m.type === 'build' && !this.answered.has(m)
    ).length
  }
  /** Answers the first build it still has, as a worker does */
  built() {
    const job = this.posted.find(
      (m) => m.type === 'build' && !this.answered.has(m)
    )
    if (job?.type !== 'build') return
    this.answered.add(job)
    this.onmessage?.({ data: { type: 'built', id: job.id, built: {} } })
  }
}

const live = () => FakeWorker.made.filter((w) => !w.terminated)
type Build = ReturnType<typeof kqmProblemBuilder>['build']
const team = { teamId: 'team', gender: 'F' } as Parameters<Build>[0]
const settings = { attacks: {} } as Parameters<Build>[1]

let createInvestmentRun: typeof import('../kqmBuildPool.js')['createInvestmentRun']
let pooledKqmReplay: typeof import('../kqmBuildPool.js')['pooledKqmReplay']
let kqmProblemBuilder: typeof import('../kqmBuildPool.js')['kqmProblemBuilder']
let releaseKqmBuilders: typeof import('../kqmBuildPool.js')['releaseKqmBuilders']
let prepareKqmBuilders: typeof import('../kqmBuildPool.js')['prepareKqmBuilders']

beforeAll(async () => {
  vi.resetModules()
  vi.doMock('@genshin-optimizer/gi/solver', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@genshin-optimizer/gi/solver')>()),
    kqmWorkersBusy: () => searches.busy,
  }))
  vi.doMock('@genshin-optimizer/engine/team', () => ({
    databaseSnapshot: snapshotSpy,
    kqmPlayParts: ({ parts }: { parts?: string[] }) => parts ?? [],
    joinedKqmPlay: (parts: { rotationTime: number }[]) => ({
      rotationTimes: parts.map((p) => p.rotationTime),
    }),
  }))
  vi.doMock('../investment', () => ({ investmentEvaluator: () => vi.fn() }))
  vi.doMock('../kqmBuild', () => ({ createKqmBuilder: vi.fn() }))
  ;({
    createInvestmentRun,
    kqmProblemBuilder,
    prepareKqmBuilders,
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
    FakeWorker.quick = true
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
    const first = builder.build(team, settings)
    expect(live()).toHaveLength(1)
    expect(snapshotSpy).toHaveBeenCalledWith(expect.anything(), {
      teamId: 'team',
      artifacts: 'team',
      omitTeamAttacks: true,
    })
    live()[0].built()
    await first
    const many = [0, 1, 2, 3, 4, 5].map(() => builder.build(team, settings))
    expect(live()).toHaveLength(3)
    for (let i = 0; i < 3; i++) for (const worker of live()) worker.built()
    await Promise.all(many)
  })

  it('start ahead of a run, and only those that have loaded get work', async () => {
    FakeWorker.quick = false
    prepareKqmBuilders()
    const builders = live()
    expect(builders.length).toBeGreaterThan(1)
    const [slow, quick] = builders
    const builder = kqmProblemBuilder({} as never, () => false)
    const two = [builder.build(team, settings), builder.build(team, settings)]
    expect(live()).toEqual(builders)
    expect(builders.flatMap((w) => w.posted)).toEqual([])
    quick.loaded()
    quick.built()
    quick.built()
    await Promise.all(two)
    expect(slow.posted).toEqual([])
    slow.loaded()
    const both = [builder.build(team, settings), builder.build(team, settings)]
    slow.built()
    quick.built()
    await Promise.all(both)
  })

  const setup = { teamId: 'team', names: [] } as unknown as Parameters<
    typeof pooledKqmReplay
  >[1]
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
      team,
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
  it('plays the parts of a play side by side, and joins them in their order', async () => {
    const parts = ['damage', 'again', 'energy']
    const play = player()!.replay({ ...input, parts } as typeof input)
    const workers = live()
    expect(workers.map((w) => w.play().input.part)).toEqual(parts)
    workers[2].played(3)
    workers[0].played(1)
    workers[1].played(2)
    expect(await play).toEqual({ rotationTimes: [1, 2, 3] })
  })
  it('cancels only its queued and running plays and ignores late replies', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '2' })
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
    vi.stubGlobal('localStorage', { getItem: () => '2' })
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
  it('plays first, then builds for the rotations a builder has', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '1' })
    vi.stubGlobal('navigator', { hardwareConcurrency: 16, deviceMemory: 8 })
    const builder = kqmProblemBuilder({} as never, () => false)
    const other = { ...settings, attacks: {} }
    const all = [settings, other, settings].map((own) =>
      builder.build(team, own)
    )
    const [worker] = live()
    const builds = () =>
      worker.posted.flatMap((m) => (m.type === 'build' ? [m.attacks] : []))
    expect(builds()).toHaveLength(1)
    worker.built()
    expect(builds().at(-1)).toEqual({ id: builds()[0].id })
    worker.built()
    expect(builds().at(-1)?.value).toBe(other.attacks)
    worker.built()
    await Promise.all(all)
    vi.stubGlobal('localStorage', { getItem: () => '2' })
    const a = player()!
    const busy = [0, 1].map(() => builder.build(team, settings))
    const waiting = builder.build(team, settings)
    const play = a.replay(input)
    worker.built()
    expect(worker.posted.at(-1)?.type).toBe('play')
    worker.played(4)
    expect((await play)?.rotationTime).toBe(4)
    for (const w of live()) w.built()
    await Promise.all([...busy, waiting])
    a.close()
  })
  it('has a second build of a known rotation wait behind the first, while there are plenty', async () => {
    const builder = kqmProblemBuilder({} as never, () => false)
    const builds = (n: number) =>
      Array.from({ length: n }, () => builder.build(team, settings))
    const first = builds(9)
    const workers = live()
    expect(workers).toHaveLength(3)
    // (a rotation's first takes long: nothing waits behind it)
    expect(workers.map((w) => w.waiting())).toEqual([1, 1, 1])
    for (const w of workers) w.built()
    expect(workers.map((w) => w.waiting())).toEqual([2, 2, 1])
    for (let i = 0; i < 4; i++) for (const w of workers) w.built()
    await Promise.all(first)
    // (few left: each goes to a builder that is free)
    const few = builds(5)
    expect(workers.map((w) => w.waiting())).toEqual([1, 1, 1])
    for (let i = 0; i < 3; i++) for (const w of workers) w.built()
    await Promise.all(few)
  })
  it('builds the waiting one again too where a builder lost its copy', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '1' })
    const builder = kqmProblemBuilder({} as never, () => false)
    const builds = [0, 1, 2, 3].map(() => builder.build(team, settings))
    const [worker] = live()
    worker.built()
    expect(worker.waiting()).toBe(2)
    const lost = worker.posted.filter((m) => m.type === 'build').slice(1)
    for (const m of lost)
      worker.onmessage?.({
        data: { type: 'missing', id: (m as { id: number }).id },
      })
    for (let i = 0; i < 8; i++) worker.built()
    await Promise.all(builds)
    const sent = worker.posted.flatMap((m) =>
      m.type === 'build' ? [m.id] : []
    )
    for (const m of lost)
      expect(sent.filter((id) => id === (m as { id: number }).id).length).toBe(
        2
      )
  })
  it('sends a builder the setup and the attacks once, then by number, and again after it lost them', async () => {
    const builder = kqmProblemBuilder({} as never, () => false)
    const sent = async (
      setup: Parameters<Build>[0],
      own: Parameters<Build>[1]
    ) => {
      const done = builder.build(setup, own)
      const job = live()[0].posted.at(-1)
      live()[0].built()
      await done
      if (job?.type !== 'build') throw Error('Expected a build')
      return job
    }
    const first = await sent(team, settings)
    expect(first.setup.value).toBe(team)
    expect(first.attacks.value).toBe(settings.attacks)
    expect(first.settings).not.toHaveProperty('attacks')
    const again = await sent(team, { ...settings })
    expect(again.setup).toEqual({ id: first.setup.id })
    expect(again.attacks).toEqual({ id: first.attacks.id })
    const other = await sent(team, { ...settings, attacks: {} })
    expect(other.setup.value).toBeUndefined()
    expect(other.attacks.value).toEqual({})
    // (it keeps the latest 12 rotations)
    for (let i = 0; i < 11; i++) await sent(team, { ...settings, attacks: {} })
    expect((await sent(team, settings)).attacks.value).toBe(settings.attacks)
  })
  it('keeps a manual choice of four builders until searches are over', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '4' })
    const builder = kqmProblemBuilder({} as never, () => false)
    const many = [0, 1, 2, 3].map(() => builder.build(team, settings))
    for (const worker of live()) worker.built()
    await Promise.all(many)
    searches.busy = true
    vi.advanceTimersByTime(5 * 60_000)
    expect(live()).toHaveLength(4)
    const next = [0, 1, 2, 3].map(() => builder.build(team, settings))
    expect(FakeWorker.made).toHaveLength(4)
    for (const worker of live()) worker.built()
    await Promise.all(next)
    searches.busy = false
    vi.advanceTimersByTime(30_000)
    expect(live()).toHaveLength(0)
  })
  it('asks for its builders again a while after their file did not load', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    FakeWorker.quick = false
    const builder = kqmProblemBuilder({} as never, () => false)
    const build = () => builder.build(team, settings).catch(() => undefined)
    const first = build()
    for (const wait of [1000, 4000, 0]) {
      for (const worker of live()) worker.onerror?.({})
      await vi.advanceTimersByTimeAsync(wait)
    }
    expect(live()).toHaveLength(0)
    await first
    const { length } = FakeWorker.made
    await build()
    expect(FakeWorker.made).toHaveLength(length)
    FakeWorker.quick = true
    await vi.advanceTimersByTimeAsync(5000)
    const later = build()
    expect(live()).toHaveLength(1)
    live()[0].built()
    expect(await later).toEqual({})
  })
})
