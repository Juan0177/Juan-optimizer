import type { AgentAnswer, AgentProgress } from '../catalog'
import { AgentError } from '../catalog'
import type { EngineCall, EngineReply, PlayerData } from './messages'
import { changesData } from './messages'

/** A thread with the engine on it, in Node or in a browser */
export interface EngineThread {
  post: (call: EngineCall) => void
  end: () => unknown
  /** Told as a call starts and is over: a program that only waits may exit */
  setBusy?: (isBusy: boolean) => void
}

export type StartEngine = (heard: {
  onReply: (reply: EngineReply) => void
  onEnd: (error: Error) => void
}) => EngineThread

export interface EnginePoolOptions {
  start: StartEngine
  maxThreads: number
  /** A thread without a call for this long ends: it holds the whole engine in memory */
  idleMs?: number
  /**
   * The player's data for a tool, and what tells it from what it was before (default: what
   * `load_inventory` brought)
   */
  playerData?: (tool: string) => { version: unknown; read: () => PlayerData }
}

export interface EngineRunOptions {
  onProgress?: (progress: AgentProgress) => void
  signal?: AbortSignal
}

export interface EnginePool {
  /**
   * Runs a tool on a thread of its own: several calls at once each get one, up to a few. A call that
   * changes the player's data is over before those after it start.
   */
  run: (
    name: string,
    input: unknown,
    options?: EngineRunOptions
  ) => Promise<AgentAnswer>
  close: () => Promise<void>
}

interface PooledThread {
  engine: EngineThread
  isBusy: boolean
  /** The version of the player's data it works with */
  version: unknown
  /** What its call hears: absent between calls */
  onReply?: (reply: EngineReply) => void
  onEnd?: (error: Error) => void
  idle?: ReturnType<typeof setTimeout>
}

/** The threads calculations run on, started when they are needed */
export function createEnginePool({
  start,
  maxThreads,
  idleMs = 2 * 60_000,
  playerData,
}: EnginePoolOptions): EnginePool {
  const threads = new Set<PooledThread>()
  const waiting: (() => void)[] = []
  let loaded = { version: 0, read: (): PlayerData => ({}) }

  async function end(thread: PooledThread) {
    clearTimeout(thread.idle)
    threads.delete(thread)
    await thread.engine.end()
  }

  function startThread(): PooledThread {
    const thread: PooledThread = {
      isBusy: false,
      version: loaded.version && undefined,
      engine: start({
        onReply: (reply) => thread.onReply?.(reply),
        onEnd: (error) => {
          threads.delete(thread)
          thread.onEnd?.(error)
        },
      }),
    }
    threads.add(thread)
    return thread
  }

  const nextFree = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const stopWaiting = () => {
        waiting.splice(waiting.indexOf(go), 1)
        reject(signal?.reason)
      }
      const go = () => {
        signal?.removeEventListener('abort', stopWaiting)
        resolve()
      }
      waiting.push(go)
      signal?.addEventListener('abort', stopWaiting, { once: true })
    })

  async function take(signal?: AbortSignal) {
    for (;;) {
      signal?.throwIfAborted()
      const free =
        [...threads].find(({ isBusy }) => !isBusy) ??
        (threads.size < maxThreads ? startThread() : undefined)
      if (free) {
        clearTimeout(free.idle)
        free.isBusy = true
        free.engine.setBusy?.(true)
        return free
      }
      await nextFree(signal)
    }
  }

  function release(thread: PooledThread) {
    thread.isBusy = false
    delete thread.onReply
    delete thread.onEnd
    if (threads.has(thread)) {
      thread.engine.setBusy?.(false)
      thread.idle = setTimeout(() => void end(thread), idleMs)
      // (Node waits for a timer before it exits)
      ;(thread.idle as { unref?: () => void }).unref?.()
    }
    waiting.shift()?.()
  }

  const ask = (
    thread: PooledThread,
    call: EngineCall,
    onProgress: EngineRunOptions['onProgress']
  ) =>
    new Promise<AgentAnswer>((resolve, reject) => {
      thread.onEnd = reject
      thread.onReply = (reply) => {
        if (reply.type === 'progress') onProgress?.(reply.progress)
        else if (reply.type === 'error')
          reject(
            reply.isCallersFault
              ? new AgentError(reply.message)
              : new Error(reply.message)
          )
        else {
          const { playerData: changed } = reply
          if (changed) {
            loaded = { version: loaded.version + 1, read: () => changed }
            thread.version = loaded.version
          }
          resolve(reply.answer)
        }
      }
      const { version, read } = playerData?.(call.name) ?? loaded
      const isBehind = thread.version !== version
      thread.version = version
      thread.engine.post({ ...call, ...(isBehind && { playerData: read() }) })
    })

  async function runOnThread(
    call: EngineCall,
    { onProgress, signal }: EngineRunOptions
  ) {
    const thread = await take(signal)
    // (a thread in the middle of a calculation hears nothing: it can only be ended)
    const stop = () => {
      thread.onEnd?.(signal?.reason)
      void end(thread)
    }
    signal?.addEventListener('abort', stop, { once: true })
    try {
      return await ask(thread, call, onProgress)
    } finally {
      signal?.removeEventListener('abort', stop)
      release(thread)
    }
  }

  let changed: Promise<unknown> = Promise.resolve()

  return {
    run(name, input, options = {}) {
      const answer = changed.then(() => runOnThread({ name, input }, options))
      if (changesData(name)) changed = answer.catch(() => {})
      return answer
    },
    async close() {
      await Promise.all([...threads].map(end))
    },
  }
}
