import type { AgentAnswer, AgentProgress } from '../catalog'
import { AgentError } from '../catalog'
import type { EngineCall, EngineReply, PlayerData } from './messages'
import { changesData, sharesWork } from './messages'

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
  /** One that may start threads of its own, for a call that shares its work (default: any may) */
  startSharing?: StartEngine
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
  /** What the player knows the asking app by: the teams opened from it say so */
  agentName?: string
}

export interface EnginePool {
  /**
   * Runs a tool on a thread of its own: several calls at once each get one, up to a few. A call that
   * changes the player's data is over before those after it start; those that share their work
   * between threads of their own come one after the other.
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

/** Threads that are started when they are needed, up to `most` at once */
class ThreadGroup {
  private readonly threads = new Set<PooledThread>()
  private readonly waiting: (() => void)[] = []

  constructor(
    private readonly start: StartEngine,
    private readonly most: number,
    /** One without a call for this long ends */
    private readonly idleMs: number,
    /** The version of the player's data one begins with */
    private readonly firstVersion: () => unknown
  ) {}

  async end(thread: PooledThread) {
    clearTimeout(thread.idle)
    this.threads.delete(thread)
    await thread.engine.end()
  }

  private startThread() {
    const thread: PooledThread = {
      isBusy: false,
      version: this.firstVersion(),
      engine: this.start({
        onReply: (reply) => thread.onReply?.(reply),
        onEnd: (error) => {
          this.threads.delete(thread)
          thread.onEnd?.(error)
        },
      }),
    }
    this.threads.add(thread)
    return thread
  }

  private readonly nextFree = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const stopWaiting = () => {
        this.waiting.splice(this.waiting.indexOf(go), 1)
        reject(signal?.reason)
      }
      const go = () => {
        signal?.removeEventListener('abort', stopWaiting)
        resolve()
      }
      this.waiting.push(go)
      signal?.addEventListener('abort', stopWaiting, { once: true })
    })

  async take(signal?: AbortSignal) {
    for (;;) {
      signal?.throwIfAborted()
      const free =
        [...this.threads].find(({ isBusy }) => !isBusy) ??
        (this.threads.size < this.most ? this.startThread() : undefined)
      if (free) {
        clearTimeout(free.idle)
        free.isBusy = true
        free.engine.setBusy?.(true)
        return free
      }
      await this.nextFree(signal)
    }
  }

  release(thread: PooledThread) {
    thread.isBusy = false
    delete thread.onReply
    delete thread.onEnd
    if (this.threads.has(thread)) {
      thread.engine.setBusy?.(false)
      thread.idle = setTimeout(() => void this.end(thread), this.idleMs)
      // (Node waits for a timer before it exits)
      ;(thread.idle as { unref?: () => void }).unref?.()
    }
    this.waiting.shift()?.()
  }

  async close() {
    await Promise.all([...this.threads].map((thread) => this.end(thread)))
  }
}

/** The threads calculations run on, started when they are needed */
export function createEnginePool({
  start,
  startSharing = start,
  maxThreads,
  idleMs = 2 * 60_000,
  playerData,
}: EnginePoolOptions): EnginePool {
  let loaded = { version: 0, read: (): PlayerData => ({}) }
  const firstVersion = () => loaded.version && undefined
  const single = new ThreadGroup(start, maxThreads, idleMs, firstVersion)
  // (it holds an engine per thread it started: too much to keep for a next call)
  const sharing = new ThreadGroup(startSharing, 1, 0, firstVersion)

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
              : Object.assign(new Error(reply.message), reply.fault)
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
    const group = sharesWork(call.name) ? sharing : single
    const thread = await group.take(signal)
    // (a thread in the middle of a calculation hears nothing: it can only be ended)
    const stop = () => {
      thread.onEnd?.(signal?.reason)
      void group.end(thread)
    }
    signal?.addEventListener('abort', stop, { once: true })
    try {
      return await ask(thread, call, onProgress)
    } finally {
      signal?.removeEventListener('abort', stop)
      group.release(thread)
    }
  }

  let changed: Promise<unknown> = Promise.resolve()

  return {
    run(name, input, options = {}) {
      const { agentName } = options
      const answer = changed.then(() =>
        runOnThread({ name, input, agentName }, options)
      )
      if (changesData(name)) changed = answer.catch(() => {})
      return answer
    },
    async close() {
      await Promise.all([single.close(), sharing.close()])
    },
  }
}
