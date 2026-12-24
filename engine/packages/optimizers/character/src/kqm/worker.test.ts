import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { KqmWorkerCommand, KqmWorkerReply } from './pool.js'

const replies: KqmWorkerReply[] = []
const scope: { onmessage?: (e: { data: KqmWorkerCommand }) => void } = {}
const send = (data: KqmWorkerCommand) => scope.onmessage!({ data })

describe('a KQM search worker', () => {
  beforeAll(async () => {
    vi.resetModules()
    vi.stubGlobal('self', scope)
    vi.stubGlobal('postMessage', (reply: KqmWorkerReply) => replies.push(reply))
    await import('./worker.js')
  })
  beforeEach(() => {
    replies.length = 0
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })
  it('answers a problem that does not compile with an error, and goes on working', async () => {
    send({ type: 'init', mainValues: {} })
    expect(() =>
      send({
        type: 'set',
        id: 1,
        problem: { id: 'broken', source: 'return )(' },
        sets: {},
        mains: [],
      })
    ).not.toThrow()
    expect(replies).toEqual([expect.objectContaining({ type: 'error', id: 1 })])
    send({ type: 'set', id: 2, problem: { id: 'unknown' }, sets: {} })
    expect(replies.at(-1)).toEqual({ type: 'missing', id: 2 })
  })
  it('reuses main stat choices with a problem and requests them again after eviction', async () => {
    const spec = { source: 'return [1]', scales: [], nTerms: 1, mins: [] }
    const task = { type: 'set', sets: {}, problem: { id: 'cached' } } as const
    send({ ...task, id: 3, problem: { ...spec, id: 'cached' }, mains: [] })
    expect(replies.at(-1)).toMatchObject({ type: 'done', id: 3 })
    send({ ...task, id: 4 })
    expect(replies.at(-1)).toMatchObject({ type: 'done', id: 4 })
    for (let i = 0; i < 8; i++)
      send({
        ...task,
        id: 5 + i,
        problem: { ...spec, id: String(i) },
        mains: [],
      })
    send({ ...task, id: 13 })
    expect(replies.at(-1)).toEqual({ type: 'missing', id: 13 })
  })
})

describe('KQM search pool', () => {
  type Listener = (event: { data: KqmWorkerReply }) => void
  const workers: FakeWorker[] = []
  class FakeWorker {
    /** Whether a new one has loaded at once */
    static quick = true
    messages: KqmWorkerCommand[] = []
    private listener!: Listener
    /** Searches answered so far */
    private answered = 0
    constructor() {
      workers.push(this)
    }
    set onmessage(listener: Listener) {
      this.listener = listener
      if (FakeWorker.quick) this.loaded()
    }
    loaded() {
      this.listener({ data: { type: 'ready' } })
    }
    postMessage(message: KqmWorkerCommand) {
      this.messages.push(message)
    }
    terminate() {}
    get sets() {
      return this.messages.flatMap((m) => (m.type === 'set' ? [m] : []))
    }
    lastSet() {
      return this.sets.at(-1)!
    }
    /** Searches it still has */
    get waiting() {
      return this.sets.length - this.answered
    }
    /** Answers the oldest search it still has, as one that took so long (ms) */
    reply(type: 'done' | 'missing' = 'done', took = 20) {
      const { id } = this.sets[this.answered++]
      this.listener({
        data: type === 'done' ? { type, id, took } : { type, id },
      })
    }
  }
  const problem = {
    id: 'p',
    source: 'return [1]',
    nTerms: 1,
    mins: [],
    scales: [],
  }

  it('starts workers on demand and resends choices on a list change or cache miss', async () => {
    const { queueKqmSetTasks, releaseKqmWorkers } = await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    try {
      const task = { problem, local: kqmProblem(problem), sets: {}, mains: [] }
      const values = {}
      const submit = (item = task) =>
        queueKqmSetTasks([item], values, () => false)[0]
      const first = submit()
      expect(workers).toHaveLength(1)
      const [worker] = workers
      expect(worker.lastSet().mains).toBe(task.mains)
      worker.reply()
      await first
      const next = submit()
      expect(worker.lastSet().mains).toBeUndefined()
      worker.reply('missing')
      expect(worker.lastSet().mains).toBe(task.mains)
      expect(worker.lastSet().problem.source).toBe(problem.source)
      worker.reply()
      await next
      const replacement = { ...task, mains: [] }
      const pending = [submit(replacement), submit(), submit()]
      expect(worker.lastSet().mains).toBe(replacement.mains)
      expect(workers).toHaveLength(3)
      for (const slot of workers) {
        expect(slot.messages.filter((x) => x.type === 'init')).toHaveLength(1)
        slot.reply()
      }
      await Promise.all(pending)
      releaseKqmWorkers()
      workers.length = 0
      const exact = queueKqmSetTasks(
        Array.from({ length: 4 }, () => ({ ...task, exact: true })),
        values,
        () => false
      )
      // (the browser does not tell the device's memory: no more than for other searches)
      expect(workers).toHaveLength(3)
      expect(workers[0].lastSet().exact).toBe(true)
      for (const slot of workers) slot.reply()
      workers[0].reply()
      await Promise.all(exact)
    } finally {
      releaseKqmWorkers()
      vi.unstubAllGlobals()
    }
  })
  it('starts workers ahead, gives work to those that have loaded, and one search more than each does', async () => {
    const { prepareKqmWorkers, queueKqmSetTasks, releaseKqmWorkers } =
      await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    workers.length = 0
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 })
    try {
      FakeWorker.quick = false
      prepareKqmWorkers()
      expect(workers).toHaveLength(3)
      const task = { problem, local: kqmProblem(problem), sets: {}, mains: [] }
      const submit = (count: number, exact?: boolean) =>
        queueKqmSetTasks(
          Array.from({ length: count }, () => ({ ...task, exact })),
          {},
          () => false
        )
      const sent = () => workers.map((w) => w.sets.length)
      const all = submit(6)
      expect(sent()).toEqual([0, 0, 0])
      workers[1].loaded()
      expect(sent()).toEqual([0, 2, 0])
      workers[2].loaded()
      expect(sent()).toEqual([0, 2, 2])
      workers[1].reply()
      expect(sent()).toEqual([0, 3, 2])
      for (let i = 0; i < 2; i++) for (const w of [1, 2]) workers[w].reply()
      workers[1].reply()
      await Promise.all(all)
      expect(sent()).toEqual([0, 4, 2])
    } finally {
      FakeWorker.quick = true
      releaseKqmWorkers()
      vi.unstubAllGlobals()
    }
  })
  it('gives a worker a problem it has, else one that none has yet', async () => {
    const { prepareKqmWorkers, queueKqmSetTasks, releaseKqmWorkers } =
      await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    workers.length = 0
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    try {
      prepareKqmWorkers()
      const local = kqmProblem(problem)
      const all = queueKqmSetTasks(
        ['a', 'a', 'a', 'b'].map((id) => ({
          problem: { ...problem, id },
          local,
          sets: {},
          mains: [],
        })),
        {},
        () => false
      )
      const ids = workers.map((w) => w.sets.map((m) => m.problem.id))
      expect(ids).toEqual([['a', 'a'], ['b'], ['a']])
      for (const w of [0, 0, 1, 2]) workers[w].reply()
      await Promise.all(all)
    } finally {
      releaseKqmWorkers()
      vi.unstubAllGlobals()
    }
  })
  it('starts more workers for long searches that prove their rolls, and sends short ones ahead', async () => {
    vi.resetModules()
    const { queueKqmSetTasks, releaseKqmWorkers } = await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    workers.length = 0
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 })
    try {
      const local = kqmProblem(problem)
      const submit = (count: number) =>
        queueKqmSetTasks(
          Array.from({ length: count }, () => ({
            problem,
            local,
            sets: {},
            mains: [],
            exact: true,
          })),
          {},
          () => false
        )
      const waiting = () => workers.map((w) => w.waiting)
      const answerAll = async (all: Promise<unknown>[], took: number) => {
        while (waiting().some(Boolean))
          for (const w of workers) if (w.waiting) w.reply('done', took)
        await Promise.all(all)
      }
      // (as many wait as three workers do in a moment: nothing waits behind one)
      const few = submit(9)
      expect(waiting()).toEqual([1, 1, 1])
      await answerAll(few, 20)
      const many = submit(60)
      expect(waiting()).toEqual([1, 1, 1, 1, 1])
      await answerAll(many, 1)
      const short = submit(10)
      expect(waiting()).toEqual([2, 2, 2, 2, 2])
      await answerAll(short, 1)
    } finally {
      releaseKqmWorkers()
      vi.unstubAllGlobals()
    }
  })
  it('finishes active and queued jobs inline when a second worker cannot start', async () => {
    vi.resetModules()
    const { queueKqmSetTasks, kqmWorkersBusy } = await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    let started = 0
    let terminated = 0
    class LimitedWorker {
      constructor() {
        if (started++) throw new Error('Worker limit')
      }
      postMessage() {}
      terminate() {
        terminated++
      }
    }
    vi.stubGlobal('Worker', LimitedWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    try {
      const task = { problem, local: kqmProblem(problem), sets: {}, mains: [] }
      const submit = () => queueKqmSetTasks([task], {}, () => false)[0]
      const running = submit()
      expect(kqmWorkersBusy()).toBe(true)
      const queued = submit()
      expect(await Promise.all([running, queued])).toEqual([
        undefined,
        undefined,
      ])
      expect(terminated).toBe(1)
      expect(kqmWorkersBusy()).toBe(false)
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})
