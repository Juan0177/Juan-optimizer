/** What hosts use of a worker (no `addEventListener`: a worker started again would not have it) */
export type SteadyWorker = Pick<
  Worker,
  'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>

/** A worker that says nothing for this long won't start (ms): on a slow line its file takes a minute */
export const WORKER_START_MS = 90_000
/** How long to wait before a file that did not load is asked for again (ms) */
const WAITS = [1000, 4000]

/**
 * A worker that is started again when its file did not load, as with a connection lost for a
 * moment, and gets all it was posted. `onerror` hears of it once that did not help either.
 */
export function steadyWorker(make: () => Worker): SteadyWorker {
  const waits = [...WAITS]
  /** Until its first message: its file has loaded then */
  let posted: unknown[] | undefined = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let worker: Worker
  let onmessage: Worker['onmessage'] = null
  const listen = () => {
    worker.onmessage = (event) => {
      posted = undefined
      onmessage?.call(worker, event)
    }
  }
  const host: SteadyWorker = {
    get onmessage() {
      return onmessage
    },
    set onmessage(listener) {
      onmessage = listener
      listen()
    },
    onerror: null,
    onmessageerror: null,
    postMessage: (message: unknown) => {
      worker.postMessage(message)
      posted?.push(message)
    },
    terminate: () => {
      clearTimeout(timer)
      posted = undefined
      worker.terminate()
    },
  }
  const start = () => {
    worker = make()
    if (onmessage) listen()
    worker.onmessageerror = (event) => host.onmessageerror?.call(worker, event)
    worker.onerror = (event) => {
      // (a script that throws has a message, and would throw again)
      const wait = posted && !event.message ? waits.shift() : undefined
      if (!wait) return host.onerror?.call(worker, event)
      event.preventDefault?.()
      worker.terminate()
      timer = setTimeout(() => {
        try {
          start()
          for (const message of posted ?? []) worker.postMessage(message)
        } catch {
          host.onerror?.call(worker, event)
        }
      }, wait)
    }
  }
  start()
  return host
}
