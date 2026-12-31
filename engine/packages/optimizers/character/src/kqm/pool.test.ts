import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { kqmParallelism, prepareKqmWorkers, releaseKqmWorkers } from './pool.js'

class FakeWorker {
  static live: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: { message?: string; preventDefault(): void }) => void
  constructor() {
    FakeWorker.live.push(this)
  }
  postMessage() {}
  terminate() {
    FakeWorker.live = FakeWorker.live.filter((worker) => worker !== this)
  }
}
const fail = (message?: string) => {
  for (const worker of FakeWorker.live)
    worker.onerror?.({ message, preventDefault: () => undefined })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  releaseKqmWorkers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('has its workers again a while after their file did not load, not after a script that throws', async () => {
  prepareKqmWorkers()
  for (const wait of [1000, 4000, 0]) {
    expect(FakeWorker.live).toHaveLength(3)
    fail()
    await vi.advanceTimersByTimeAsync(wait)
  }
  expect(FakeWorker.live).toHaveLength(0)
  expect(kqmParallelism()).toBe(1)
  await vi.advanceTimersByTimeAsync(5000)
  expect(kqmParallelism()).toBe(3)

  prepareKqmWorkers()
  expect(FakeWorker.live).toHaveLength(3)
  fail('It broke')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(kqmParallelism()).toBe(1)
})
