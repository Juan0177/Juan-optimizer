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

describe('a transaction that the browser ends', () => {
  type Ends = {
    error: Error | null
    onerror?: () => void
    onabort?: () => void
  }
  /** A database whose next `times` reads fail: the request first, then the transaction with `error` */
  const ending = (times: number, error: Error | null) => {
    const opened = vi.fn(() => {
      const request: Request = {}
      queueMicrotask(() => {
        request.result =
          opened.mock.calls.length > times
            ? database('ayaka')
            : {
                close: () => {},
                transaction: () => {
                  const transaction: Ends & { objectStore: () => object } = {
                    error: null,
                    objectStore: () => ({ get: () => ({}) }),
                  }
                  queueMicrotask(() => {
                    transaction.onerror?.()
                    transaction.error = error
                    transaction.onabort?.()
                  })
                  return transaction
                },
              }
        request.onsuccess?.()
      })
      return request
    })
    vi.stubGlobal('indexedDB', { open: opened })
    return opened
  }

  it('is read again, with a new connection', async () => {
    const opened = ending(1, new Error('no transaction in progress'))
    const events = read()
    await vi.advanceTimersByTimeAsync(0)
    expect(events).toEqual(['ayaka'])
    expect(opened).toHaveBeenCalledTimes(2)
  })

  it.each([
    [new Error('no transaction in progress'), 'no transaction in progress'],
    [null, 'The sync data were cut off'],
  ])('says why when that fails too (%s)', async (error, message) => {
    const opened = ending(2, error)
    const events = read()
    await vi.advanceTimersByTimeAsync(0)
    expect(events).toEqual([message])
    expect(opened).toHaveBeenCalledTimes(2)
  })
})
