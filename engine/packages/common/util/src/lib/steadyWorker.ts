import { awakeTimeout } from './awakeTimeout'

/** What hosts use of a worker (no `addEventListener`: a worker started again would not have it) */
export type SteadyWorker = Pick<
  Worker,
  'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>

/** A worker that says nothing for this long won't start (ms) */
export const WORKER_START_MS = 60_000
/** Work that went on without workers, as their file did not load, has them again after this long (ms) */
export const WORKER_AGAIN_MS = 5000
/** One that `saysReady` and has not by then gets a second one beside it (ms) */
const SILENT_MS = 20_000
/** How long to wait before a file that did not load is asked for again (ms) */
const WAITS = [1000, 4000]

/**
 * A worker that is started again when its file did not load, as with a connection lost for a
 * moment, and gets all it was posted. `onerror` hears of it once that did not help either.
 *
 * `saysReady`: it posts something as soon as it is asked. Its file can also never come, without an
 * error, while others do: a second one is then started beside it, and the first to answer stays.
 */
export function steadyWorker(
  make: () => Worker,
  { saysReady = false } = {}
): SteadyWorker {
  const waits = [...WAITS]
  /** Until its first message: its file has loaded then */
  let posted: unknown[] | undefined = []
  let again: ReturnType<typeof setTimeout> | undefined
  let endSilent: (() => void) | undefined
  /** The one that answers, or those that still may */
  let workers: Worker[] = []
  let onmessage: Worker['onmessage'] = null
  const listenTo = (worker: Worker) => {
    worker.onmessage = (event) => {
      if (posted) {
        posted = undefined
        endSilent?.()
        keepOnly(worker)
      }
      onmessage?.call(worker, event)
    }
  }
  const host: SteadyWorker = {
    get onmessage() {
      return onmessage
    },
    // (only from here on: what a worker says before would be lost)
    set onmessage(listener) {
      onmessage = listener
      for (const worker of workers) listenTo(worker)
    },
    onerror: null,
    onmessageerror: null,
    postMessage: (message: unknown) => {
      for (const worker of workers) worker.postMessage(message)
      posted?.push(message)
    },
    terminate: () => {
      clearTimeout(again)
      endSilent?.()
      posted = undefined
      keepOnly()
    },
  }
  const keepOnly = (kept?: Worker) => {
    for (const worker of workers) if (worker !== kept) worker.terminate()
    workers = kept ? [kept] : []
  }
  const start = () => {
    const worker = make()
    workers.push(worker)
    if (onmessage) listenTo(worker)
    worker.onmessageerror = (event) => host.onmessageerror?.call(worker, event)
    worker.onerror = (event) => {
      const others = workers.filter((other) => other !== worker)
      // (a script that throws has a message, and would throw again)
      const wait =
        posted && !others.length && !event.message ? waits.shift() : undefined
      if (!others.length && !wait) return host.onerror?.call(worker, event)
      event.preventDefault?.()
      worker.terminate()
      workers = others
      if (wait)
        again = setTimeout(() => {
          try {
            startAgain()
          } catch {
            host.onerror?.call(worker, event)
          }
        }, wait)
    }
  }
  const startAgain = () => {
    start()
    for (const message of posted ?? []) workers.at(-1)?.postMessage(message)
  }
  start()
  if (saysReady && posted)
    endSilent = awakeTimeout(() => {
      if (workers.length !== 1) return
      try {
        startAgain()
      } catch {
        // (the first one may still come)
      }
    }, SILENT_MS)
  return host
}
