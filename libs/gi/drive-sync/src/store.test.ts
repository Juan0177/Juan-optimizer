import { kept } from './store'

/* The sync's data in a browser that answers late: only `open` is there, and answers as told */

type Request = { result?: object; onsuccess?: () => void }
let request: Request
beforeEach(() => {
  vi.useFakeTimers()
  request = {}
  vi.stubGlobal('indexedDB', { open: () => request })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A database with one value, for whatever is read */
const database = (value: string) => ({
  close: () => {},
  transaction: () => {
    const transaction = {
      oncomplete: () => {},
      objectStore: () => ({ get: () => ({ result: value }) }),
    }
    queueMicrotask(() => transaction.oncomplete())
    return transaction
  },
})
const read = () => {
  const events: unknown[] = []
  void kept.get('account').then(
    (value) => events.push(value),
    (error: Error) => events.push(error.message)
  )
  return events
}

it('gives up on a database that does not open', async () => {
  const events = read()
  await vi.advanceTimersByTimeAsync(9_999)
  expect(events).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(events).toEqual(['The sync data would not open'])
})

it('reads what a phone that fell asleep meanwhile answers as it wakes', async () => {
  const events = read()
  vi.setSystemTime(Date.now() + 600_000)
  await vi.advanceTimersToNextTimerAsync()
  request.result = database('ayaka')
  request.onsuccess?.()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(events).toEqual(['ayaka'])
})
