import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as UpdateCheck from './updateCheck'

/** The module afresh (its state: the live build seen, a Reload under way) */
const load = () => vi.importActual<typeof UpdateCheck>('./updateCheck')

const realLocation = window.location
let reload: ReturnType<typeof vi.fn>

/** A service worker: told 'skipWaiting', it takes over (the page's controller changes) */
function worker(
  container: EventTarget,
  state: ServiceWorkerState = 'installed'
) {
  const w = Object.assign(new EventTarget(), {
    state,
    postMessage: vi.fn((message: unknown) => {
      if (message === 'skipWaiting')
        setTimeout(() => container.dispatchEvent(new Event('controllerchange')))
    }),
  })
  return w as unknown as ServiceWorker & {
    postMessage: ReturnType<typeof vi.fn>
  }
}

function serviceWorkers(reg: Partial<ServiceWorkerRegistration>) {
  const container = new EventTarget()
  Object.assign(container, { getRegistration: async () => reg })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  })
  return container
}

const live = (build: string, ms = 0) =>
  vi.fn(
    () =>
      new Promise((resolve) =>
        setTimeout(
          () =>
            resolve({
              ok: true,
              json: async () => ({ build, version: '9.9.9' }),
            }),
          ms
        )
      )
  )

beforeEach(() => {
  vi.resetModules()
  reload = vi.fn()
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, reload },
  })
  sessionStorage.clear()
})
afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: realLocation,
  })
  Reflect.deleteProperty(navigator, 'serviceWorker')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the update notice’s Reload (applyUpdate)', () => {
  it('lets the waiting worker take over, then reloads once, however often it is asked', async () => {
    const container = new EventTarget()
    const waiting = worker(container)
    const reg = {
      waiting,
      installing: null,
      update: vi.fn(async () => undefined),
    }
    Object.assign(container, { getRegistration: async () => reg })
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: container,
    })
    const { applyUpdate } = await load()
    const taken = vi.fn()
    container.addEventListener('controllerchange', taken)
    await Promise.all([applyUpdate(), applyUpdate()])
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
    expect(waiting.postMessage).toHaveBeenCalledWith('skipWaiting')
    // (the new worker took over before the reload)
    expect(taken).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for a worker the browser is still installing', async () => {
    const reg: Partial<ServiceWorkerRegistration> & {
      waiting: ServiceWorker | null
    } = {
      waiting: null,
      installing: null,
    }
    const container = serviceWorkers(reg)
    const installing = worker(container, 'installing')
    reg.update = vi.fn(async () => {
      Object.assign(reg, { installing })
      setTimeout(() => {
        Object.assign(reg, { installing: null, waiting: installing })
        Object.assign(installing, { state: 'installed' })
        installing.dispatchEvent(new Event('statechange'))
      }, 20)
      return reg as ServiceWorkerRegistration
    })
    const { applyUpdate } = await load()
    await applyUpdate()
    expect(installing.postMessage).toHaveBeenCalledWith('skipWaiting')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads without a service worker, or when none is waiting', async () => {
    const { applyUpdate } = await load()
    await applyUpdate()
    expect(reload).toHaveBeenCalledTimes(1)
    vi.resetModules()
    serviceWorkers({
      waiting: null,
      installing: null,
      update: vi.fn(async () => undefined),
    } as never)
    const again = await load()
    await again.applyUpdate()
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('reloads even when the worker never takes over', async () => {
    vi.useFakeTimers()
    const container = new EventTarget()
    const waiting = Object.assign(new EventTarget(), {
      state: 'installed',
      postMessage: vi.fn(),
    })
    Object.assign(container, {
      getRegistration: async () => ({
        waiting,
        installing: null,
        update: async () => undefined,
      }),
    })
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: container,
    })
    const { applyUpdate } = await load()
    const done = applyUpdate()
    await vi.advanceTimersByTimeAsync(3000)
    await done
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('the check as the app opens (startUpdateCheck)', () => {
  it('reloads onto a newer live build once, before anything is clicked', async () => {
    vi.stubGlobal('fetch', live('newer'))
    const first = await load()
    first.startUpdateCheck()
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    // (the reloaded page still older: no second reload for that build)
    vi.resetModules()
    const second = await load()
    second.startUpdateCheck()
    await vi.waitFor(() => expect(second.newerBuild()).toBe('newer'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads once the user has clicked or pressed a key: the notice says it instead', async () => {
    vi.stubGlobal('fetch', live('newer', 50))
    const { startUpdateCheck, newerBuild } = await load()
    startUpdateCheck()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
    await vi.waitFor(() => expect(newerBuild()).toBe('newer'))
    await new Promise((r) => setTimeout(r, 20))
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing when the live build is this one', async () => {
    const { currentBuild } = await load()
    vi.resetModules()
    vi.stubGlobal('fetch', live(currentBuild))
    const { startUpdateCheck, newerBuild } = await load()
    startUpdateCheck()
    await new Promise((r) => setTimeout(r, 20))
    expect(newerBuild()).toBeUndefined()
    expect(reload).not.toHaveBeenCalled()
  })
})
