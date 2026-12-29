import { awakeTimeout } from './awakeTimeout'

describe('a time limit that is not over because the device slept', () => {
  const run = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    run.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is over after its time, once', () => {
    awakeTimeout(run, 2500)
    vi.advanceTimersByTime(2499)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('has most of its time left after a sleep at its start', () => {
    const sleep = (ms: number) => {
      vi.setSystemTime(Date.now() + ms)
      // (what was due meanwhile comes at once, and only that)
      vi.advanceTimersToNextTimer()
    }
    awakeTimeout(run, 20_000)
    vi.advanceTimersByTime(4000)
    sleep(600_000)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(14_999)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('can be stopped at any time', () => {
    const stop = awakeTimeout(run, 3000)
    vi.advanceTimersByTime(2000)
    stop()
    vi.advanceTimersByTime(60_000)
    expect(run).not.toHaveBeenCalled()
  })
})
