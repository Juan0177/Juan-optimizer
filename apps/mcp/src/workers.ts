import { availableParallelism, totalmem } from 'node:os'
import type { Transferable } from 'node:worker_threads'
import { Worker as Thread } from 'node:worker_threads'
import { packagedFile } from './packaged'

const GB = 1024 ** 3

/** Without a cap a thread keeps close to 1 GB, mostly garbage; with it about half, as fast */
export const THREAD_LIMITS = {
  maxYoungGenerationSizeMb: 48,
  maxOldGenerationSizeMb: 1024,
}

/** What the engine goes by as it shares its work, as a browser tells it */
export interface Machine {
  hardwareConcurrency: number
  deviceMemory: number
}

/** Left to the player's game, or whatever else runs */
const CORES_LEFT = 2

/** This computer, as the engine is told of it */
export const thisMachine = (): Machine => ({
  hardwareConcurrency: Math.max(1, availableParallelism() - CORES_LEFT),
  deviceMemory: Math.max(1, Math.round(totalmem() / GB)),
})

/** What each thread is started with: a script of the engine's, and the computer it runs on */
export interface WorkerStart {
  script: string
  machine: Machine
}

type Heard<Event> = ((event: Event) => void) | null

/** What a message hands over instead of copying it */
export interface Handed {
  transfer?: Transferable[]
}

/** A browser's worker on a thread of Node's: as much of one as the engine uses */
const engineWorker = (machine: Machine, runner: URL) =>
  class EngineWorker {
    onmessage: Heard<{ data: unknown }> = null
    onmessageerror: Heard<{ data: unknown }> = null
    onerror: Heard<{ message: string; preventDefault: () => void }> = null
    private readonly thread: Thread

    constructor(script: URL | string) {
      this.thread = new Thread(runner, {
        workerData: { script: String(script), machine } satisfies WorkerStart,
        resourceLimits: THREAD_LIMITS,
        // (what it logs is not for the program's output: agents talk through that)
        stdout: true,
      })
      this.thread.on('message', (data) => this.onmessage?.({ data }))
      this.thread.on('messageerror', (data) => this.onmessageerror?.({ data }))
      this.thread.on('error', ({ message }) =>
        this.onerror?.({ message, preventDefault: () => {} })
      )
    }

    postMessage(message: unknown, { transfer }: Handed = {}) {
      this.thread.postMessage(message, transfer)
    }

    terminate() {
      void this.thread.terminate()
    }
  }

/**
 * Lets the engine start threads from this one, as it does in a browser (the build makes its
 * `Worker` this one; where it is missing, the engine does all on the thread it is on)
 */
export function giveWorkers(
  machine: Machine,
  runner = packagedFile('worker.mjs')
) {
  Object.assign(globalThis, { EngineWorker: engineWorker(machine, runner) })
  Object.defineProperty(globalThis, 'navigator', {
    value: machine,
    configurable: true,
  })
}
