/*
 * Chrome gives all the tabs of one process 4 GB of JavaScript memory together. Tabs of the site are
 * in one where one is a duplicate of the other, or where very many are open. So a tab tells the
 * others of its large runs, and each knows of those in its process.
 */

const CHANNEL = 'stellar-large-runs'
/** A tab in another process hears within this long (ms) */
const HEARD_WITHIN = 20

type Message =
  | { type: 'runs' | 'asks' | 'shares'; from: string; to?: string }
  | { type: 'heard'; from: string; to: string; at: number }

const tab = Math.random().toString(36).slice(2)
const lockOf = (name: string) => `${CHANNEL}:${name}`

let runs = 0
let stop: (() => void) | undefined
/** The tabs with a large run in this one's process */
const others = new Set<string>()
const followers = new Set<() => void>()
const tellFollowers = () => {
  for (const follower of followers) follower()
}

/** Whether another tab with a large run takes from the memory this one has */
export const isMemoryShared = () => others.size > 0
/** Calls `follower` as that changes, during this tab's own large runs; the returned function stops it */
export function followSharedMemory(follower: () => void) {
  followers.add(follower)
  return () => {
    followers.delete(follower)
  }
}

/** A run that takes much memory begins; call what it returns as it ends */
export function beginLargeRun(): () => void {
  if (!runs++) stop = tellTabs()
  let hasEnded = false
  return () => {
    if (hasEnded) return
    hasEnded = true
    if (--runs) return
    stop?.()
    stop = undefined
  }
}

function tellTabs() {
  // (Chrome's own: elsewhere tabs have no such limit together)
  const isLimited = 'memory' in globalThis.performance
  const locks = globalThis.navigator?.locks
  if (!isLimited || !locks || typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  const ended = new AbortController()
  /** When this tab stopped being busy, by the tab it asked */
  const asked = new Map<string, number>()
  const post = (message: Message) => channel.postMessage(message)

  // (the lock goes with the tab, also where that dies)
  const hold = (name: string, use: () => Promise<void> | void) =>
    void locks
      .request(lockOf(name), { signal: ended.signal }, use)
      .catch(() => undefined)
  const add = (other: string) => {
    if (others.has(other)) return
    others.add(other)
    hold(other, () => {
      others.delete(other)
      tellFollowers()
    })
    tellFollowers()
  }
  /** The tabs of a process have one thread: kept busy here, the other hears only after it */
  const ask = (other: string) => {
    post({ type: 'asks', from: tab, to: other })
    const end = Date.now() + HEARD_WITHIN
    while (Date.now() < end);
    asked.set(other, end)
  }
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.to && data.to !== tab) return
    if (data.type === 'heard') {
      if (data.at < (asked.get(data.from) ?? Number.POSITIVE_INFINITY)) return
      add(data.from)
      post({ type: 'shares', from: tab, to: data.from })
    } else if (data.type === 'asks')
      post({ type: 'heard', from: tab, to: data.from, at: Date.now() })
    else if (data.type === 'runs') ask(data.from)
    else add(data.from)
  }
  hold(
    tab,
    () =>
      new Promise((resolve) => {
        ended.signal.addEventListener('abort', () => resolve())
        post({ type: 'runs', from: tab })
      })
  )
  return () => {
    ended.abort()
    channel.close()
    others.clear()
  }
}
