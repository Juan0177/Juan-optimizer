import { availableParallelism, constants, setPriority, totalmem } from 'node:os'
import { Worker } from 'node:worker_threads'
import type {
  EngineCall,
  EnginePoolOptions,
  EngineReply,
  StartEngine,
} from '@genshin-optimizer/gi/agent/threads'
import { createEnginePool } from '@genshin-optimizer/gi/agent/threads'
import type * as Engine from './engine'
import type { EngineStart } from './engine'
import { THREAD_LIMITS, thisMachine } from './workers'

const GB = 1024 ** 3

/** Half the processor and a thread per 4 GB of memory: the player's game may run beside it */
const usualThreads = () =>
  Math.max(
    1,
    Math.min(
      4,
      Math.floor(availableParallelism() / 2),
      Math.round(totalmem() / (4 * GB))
    )
  )

/** Node's permission mode, where it was not told that threads may be started */
const isRefused = (error: unknown) =>
  (error as NodeJS.ErrnoException).code === 'ERR_ACCESS_DENIED'

/** The calls on the program's own thread: they share the engine's modules, so one at a time */
let lastCall: Promise<unknown> = Promise.resolve()

/**
 * The engine on the program's own thread, where no other may be started. Nothing else is answered
 * while it calculates, and a call that is stopped goes on unheard.
 */
const startHere =
  (script: URL): StartEngine =>
  ({ onReply, onEnd }) => {
    // (agents talk through the program's output: nothing else may get there)
    const { error: log } = console
    Object.assign(console, { log, info: log, debug: log })
    let answer: ReturnType<typeof Engine.startEngine> | undefined
    let isOver = false
    const run = async (call: EngineCall) => {
      if (isOver) return
      if (!answer) {
        const { startEngine }: typeof Engine = await import(
          /* @vite-ignore */ script.href
        )
        answer = startEngine((reply) => {
          if (!isOver) onReply(reply)
        })
      }
      await answer(call)
    }
    return {
      post: (call) => {
        lastCall = lastCall.then(() => run(call)).catch(onEnd)
      },
      end: () => {
        isOver = true
      },
    }
  }

const startOn =
  (script: URL, begins: () => EngineStart = () => ({})): StartEngine =>
  ({ onReply, onEnd }) => {
    let worker: Worker
    try {
      worker = new Worker(script, {
        workerData: begins(),
        resourceLimits: THREAD_LIMITS,
        // (agents talk through the program's output: nothing else may get there)
        stdout: true,
      })
    } catch (error) {
      if (!isRefused(error)) throw error
      return startHere(script)({ onReply, onEnd })
    }
    worker.on('message', (reply: EngineReply) => onReply(reply))
    worker.on('error', onEnd)
    worker.on('exit', () => onEnd(new Error('The engine stopped.')))
    return {
      post: (call) => worker.postMessage(call),
      end: () => worker.terminate(),
      setBusy: (isBusy) => (isBusy ? worker.ref() : worker.unref()),
    }
  }

/** A search takes most of the processor: whatever else runs goes first, the player's game above all */
function stepBack() {
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
  } catch {
    // (not allowed here: it runs like any program)
  }
}

/** The engine on Node's threads; `script`: what runs on each */
export const createNodePool = ({
  script,
  maxThreads = usualThreads(),
  ...options
}: { script: URL } & Partial<EnginePoolOptions>) =>
  createEnginePool({
    ...options,
    start: startOn(script),
    startSharing: startOn(script, () => {
      stepBack()
      return { machine: thisMachine() }
    }),
    maxThreads,
  })
