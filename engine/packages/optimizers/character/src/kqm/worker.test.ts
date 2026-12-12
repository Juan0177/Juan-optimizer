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
  it('starts workers on demand and resends choices on a list change or cache miss', async () => {
    const { queueKqmSetTasks, releaseKqmWorkers } = await import('./pool.js')
    const { kqmProblem } = await import('./problem.js')
    const workers: FakeWorker[] = []
    class FakeWorker {
      messages: KqmWorkerCommand[] = []
      onmessage!: (event: { data: KqmWorkerReply }) => void
      constructor() {
        workers.push(this)
      }
      postMessage(message: KqmWorkerCommand) {
        this.messages.push(message)
      }
      terminate() {}
      lastSet() {
        const command = this.messages.at(-1)
        if (command?.type !== 'set') throw Error('Expected a set')
        return command
      }
      reply(type: 'done' | 'missing' = 'done') {
        this.onmessage({ data: { type, id: this.lastSet().id } })
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    try {
      const problem = {
        id: 'p',
        source: 'return [1]',
        nTerms: 1,
        mins: [],
        scales: [],
      }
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
        Array.from({ length: 3 }, () => ({ ...task, exact: true })),
        values,
        () => false
      )
      expect(workers).toHaveLength(2)
      expect(workers[0].lastSet().exact).toBe(true)
      workers[0].reply()
      workers[1].reply()
      workers[0].reply()
      await Promise.all(exact)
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
      const problem = {
        id: 'p',
        source: 'return [1]',
        nTerms: 1,
        mins: [],
        scales: [],
      }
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
