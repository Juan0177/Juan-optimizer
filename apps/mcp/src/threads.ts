import { availableParallelism, constants, setPriority, totalmem } from 'node:os'
import { Worker } from 'node:worker_threads'
import type {
  EnginePoolOptions,
  EngineReply,
  StartEngine,
} from '@genshin-optimizer/gi/agent/threads'
import { createEnginePool } from '@genshin-optimizer/gi/agent/threads'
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

const startOn =
  (script: URL, begins: () => EngineStart = () => ({})): StartEngine =>
  ({ onReply, onEnd }) => {
    const worker = new Worker(script, {
      workerData: begins(),
      resourceLimits: THREAD_LIMITS,
      // (agents talk through the program's output: nothing else may get there)
      stdout: true,
    })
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
