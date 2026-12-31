type Tab = typeof import('./sharedMemory')

/** The process of the tab that opens a channel or asks for a lock now */
let process = 0
interface Lock {
  tab: object
  use: () => unknown
}
const queues = new Map<string, Lock[]>()
const channels = new Set<FakeChannel>()

/** A tab in another process hears while the one that tells is busy, one in the same only after it */
class FakeChannel {
  process = process
  onmessage?: (event: { data: unknown }) => void
  constructor() {
    channels.add(this)
  }
  postMessage(data: unknown) {
    for (const channel of channels) {
      if (channel === this) continue
      const hear = () => channels.has(channel) && channel.onmessage?.({ data })
      if (channel.process === this.process) setTimeout(hear)
      else hear()
    }
  }
  close() {
    channels.delete(this)
  }
}

async function serve(name: string) {
  const [lock] = queues.get(name)!
  if (!lock) return
  await lock.use()
  if (queues.get(name)![0] !== lock) return
  queues.get(name)!.shift()
  void serve(name)
}
const locks = {
  request: (
    name: string,
    { signal }: { signal: AbortSignal },
    use: () => unknown
  ) => {
    const queue = queues.get(name) ?? []
    queues.set(name, queue)
    const lock = { tab: signal, use }
    queue.push(lock)
    signal.addEventListener('abort', () => {
      const at = queue.indexOf(lock)
      if (at > 0) queue.splice(at, 1)
    })
    if (queue.length === 1) setTimeout(() => serve(name))
    return Promise.resolve()
  },
}

async function openTab(own: number) {
  vi.resetModules()
  const tab: Tab = await import('./sharedMemory.js')
  return {
    ...tab,
    begin: () => {
      process = own
      return tab.beginLargeRun()
    },
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 200))

describe('the memory of a process', () => {
  beforeEach(() => {
    queues.clear()
    channels.clear()
    vi.stubGlobal('BroadcastChannel', FakeChannel)
    vi.stubGlobal('navigator', { locks })
    vi.stubGlobal('performance', { memory: {} })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is shared with a tab in it while both have a large run', async () => {
    const [a, b] = [await openTab(1), await openTab(1)]
    const changes = vi.fn()
    a.followSharedMemory(changes)
    const endA = a.begin()
    await settle()
    expect(a.isMemoryShared()).toBe(false)
    const endB = b.begin()
    await settle()
    expect([a.isMemoryShared(), b.isMemoryShared()]).toEqual([true, true])
    expect(changes).toHaveBeenCalledTimes(1)
    endB()
    await settle()
    expect(a.isMemoryShared()).toBe(false)
    expect(changes).toHaveBeenCalledTimes(2)
    b.begin()
    await settle()
    expect([a.isMemoryShared(), b.isMemoryShared()]).toEqual([true, true])
    endA()
    await settle()
    expect(b.isMemoryShared()).toBe(false)
  })

  it('is not with a tab in another process', async () => {
    const [a, b] = [await openTab(1), await openTab(2)]
    a.begin()
    await settle()
    b.begin()
    await settle()
    expect([a.isMemoryShared(), b.isMemoryShared()]).toEqual([false, false])
  })

  it('is told of each tab in it on its own, also as they begin at once', async () => {
    const [a, b, c] = [await openTab(1), await openTab(1), await openTab(2)]
    const ends = [a.begin(), b.begin(), c.begin()]
    await settle()
    expect([a, b, c].map((tab) => tab.isMemoryShared())).toEqual([
      true,
      true,
      false,
    ])
    ends[1]()
    await settle()
    expect(a.isMemoryShared()).toBe(false)
  })

  it('goes on being shared until the last run of a tab ends', async () => {
    const [a, b] = [await openTab(1), await openTab(1)]
    a.begin()
    const [first, second] = [b.begin(), b.begin()]
    await settle()
    first()
    first()
    await settle()
    expect(a.isMemoryShared()).toBe(true)
    second()
    await settle()
    expect(a.isMemoryShared()).toBe(false)
  })

  it('is no matter where a browser gives each tab its own', async () => {
    vi.stubGlobal('performance', {})
    const [a, b] = [await openTab(1), await openTab(1)]
    a.begin()
    b.begin()()
    await settle()
    expect(channels.size).toBe(0)
    expect(a.isMemoryShared()).toBe(false)
  })
})
