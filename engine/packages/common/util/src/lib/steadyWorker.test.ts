import type { SteadyWorker } from './steadyWorker'
import { steadyWorker } from './steadyWorker'

class FakeWorker {
  static made: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: { message?: string }) => void
  posted: unknown[] = []
  isOver = false
  constructor() {
    FakeWorker.made.push(this)
  }
  postMessage(message: unknown) {
    this.posted.push(message)
  }
  terminate() {
    this.isOver = true
  }
}
const last = () => FakeWorker.made.at(-1)!

describe('a worker that is started again when it did not load', () => {
  let worker: SteadyWorker
  const heard: unknown[] = []
  const onError = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWorker.made = []
    heard.length = 0
    onError.mockClear()
    worker = steadyWorker(() => new FakeWorker() as unknown as Worker)
    worker.onmessage = ({ data }) => heard.push(data)
    worker.onerror = onError
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('gets what it was asked before and while it waited', () => {
    worker.postMessage('job')
    last().onerror!({})
    expect(FakeWorker.made[0].isOver).toBe(true)
    worker.postMessage('more')
    vi.advanceTimersByTime(1000)
    expect(FakeWorker.made).toHaveLength(2)
    expect(last().posted).toEqual(['job', 'more'])
    last().onmessage!({ data: 'answer' })
    expect(heard).toEqual(['answer'])
    expect(onError).not.toHaveBeenCalled()
  })

  it('says so when it did not load the third time', () => {
    last().onerror!({})
    vi.advanceTimersByTime(1000)
    last().onerror!({})
    vi.advanceTimersByTime(4000)
    expect(onError).not.toHaveBeenCalled()
    last().onerror!({})
    expect(onError).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(3)
  })

  it('is not started again after an error of its script, or once it has answered', () => {
    last().onerror!({ message: 'boom' })
    expect(onError).toHaveBeenCalledTimes(1)
    last().onmessage!({ data: 'answer' })
    last().onerror!({})
    expect(onError).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(1)
  })

  it('stays ended', () => {
    last().onerror!({})
    worker.terminate()
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(1)
  })

  it('has no second one beside it, unless it says when it is ready', () => {
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(1)
  })
})

describe('a worker whose file never comes', () => {
  let worker: SteadyWorker
  const heard: unknown[] = []
  const onError = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWorker.made = []
    heard.length = 0
    onError.mockClear()
    worker = steadyWorker(() => new FakeWorker() as unknown as Worker, {
      saysReady: true,
    })
    worker.onmessage = ({ data }) => heard.push(data)
    worker.onerror = onError
    worker.postMessage('job')
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['second', 1, 0],
    ['first', 0, 1],
  ])('has another beside it: the %s answers, and the other one ends', (_, answers, ends) => {
    vi.advanceTimersByTime(20_000)
    const { made } = FakeWorker
    expect(made).toHaveLength(2)
    expect(made[0].isOver).toBe(false)
    worker.postMessage('more')
    expect(made.map(({ posted }) => posted)).toEqual([
      ['job', 'more'],
      ['job', 'more'],
    ])
    made[answers].onmessage!({ data: 'ready' })
    expect(made.map(({ isOver }) => isOver)).toEqual([ends === 0, ends === 1])
    worker.postMessage('next')
    expect(made[answers].posted).toEqual(['job', 'more', 'next'])
    expect(made[ends].posted).toEqual(['job', 'more'])
    expect(heard).toEqual(['ready'])
    vi.advanceTimersByTime(60_000)
    expect(made).toHaveLength(2)
  })

  it('has none once it has answered, or has ended', () => {
    last().onmessage!({ data: 'ready' })
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(1)
    const other = steadyWorker(() => new FakeWorker() as unknown as Worker, {
      saysReady: true,
    })
    other.terminate()
    vi.advanceTimersByTime(60_000)
    expect(FakeWorker.made).toHaveLength(2)
  })

  it('is heard of only when the second one fails too', () => {
    vi.advanceTimersByTime(20_000)
    const [first, second] = FakeWorker.made
    first.onerror!({})
    expect(first.isOver).toBe(true)
    expect(onError).not.toHaveBeenCalled()
    second.onerror!({ message: 'boom' })
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('ends both', () => {
    vi.advanceTimersByTime(20_000)
    worker.terminate()
    expect(FakeWorker.made.every(({ isOver }) => isOver)).toBe(true)
  })
})
