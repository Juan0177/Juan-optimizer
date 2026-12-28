// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The browser's locks: each name is held by one at a time, the others wait for it */
function browserLocks() {
  const held = new Set<string>()
  const waiting = new Map<string, Set<() => void>>()
  return {
    request: (
      name: string,
      { signal }: { signal: AbortSignal },
      use: () => Promise<void>
    ) =>
      new Promise<void>((resolve, reject) => {
        const queue = waiting.get(name) ?? new Set()
        waiting.set(name, queue)
        const take = () => {
          if (held.has(name)) return
          queue.delete(take)
          held.add(name)
          void use().then(() => {
            held.delete(name)
            for (const next of queue) next()
            resolve()
          })
        }
        queue.add(take)
        signal.addEventListener('abort', () => {
          if (queue.delete(take)) reject(signal.reason)
        })
        take()
      }),
  }
}

/** A page of the site opened in a tab: its own memory, the tab's `sessionStorage` */
async function openPage() {
  vi.resetModules()
  return import('./tabId')
}
const leave = () => window.dispatchEvent(new Event('pagehide'))

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: browserLocks(),
  })
})
afterEach(() => {
  leave()
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'locks')
})

describe('a browser tab’s id', () => {
  it('stays the same when the page is loaded again', async () => {
    const before = (await openPage()).tabId()
    expect(before).toBeTruthy()
    leave()
    await vi.advanceTimersByTimeAsync(0)
    expect((await openPage()).tabId()).toBe(before)
  })

  it('is waited for while the page before is still being left', async () => {
    const before = (await openPage()).tabId()
    const page = await openPage()
    const onId = vi.fn()
    page.followTabId(onId)
    expect(page.tabId()).toBeUndefined()
    leave()
    await vi.advanceTimersByTimeAsync(10)
    expect(page.tabId()).toBe(before)
    expect(onId).toHaveBeenCalledTimes(1)
  })

  it('is a new one in a duplicated tab, and the first keeps its own', async () => {
    const first = await openPage()
    const id = first.tabId()
    // (the copy starts with the first one's `sessionStorage`)
    const copy = await openPage()
    expect(copy.tabId()).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1000)
    expect(copy.tabId()).toBeTruthy()
    expect(copy.tabId()).not.toBe(id)
    expect(sessionStorage.getItem('kqmTab')).toBe(copy.tabId())
    expect(first.tabId()).toBe(id)
  })

  it('is known at once in a browser without locks', async () => {
    Reflect.deleteProperty(navigator, 'locks')
    const before = (await openPage()).tabId()
    expect(before).toBeTruthy()
    expect((await openPage()).tabId()).toBe(before)
  })
})
