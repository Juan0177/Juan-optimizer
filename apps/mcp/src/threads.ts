import { availableParallelism, totalmem } from 'node:os'
import { Worker } from 'node:worker_threads'
import type {
  EnginePoolOptions,
  EngineReply,
  StartEngine,
} from '@genshin-optimizer/gi/agent/threads'
import { createEnginePool } from '@genshin-optimizer/gi/agent/threads'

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

/** Without a cap a thread keeps close to 1 GB, mostly garbage; with it about half, as fast */
const LIMITS = { maxYoungGenerationSizeMb: 48, maxOldGenerationSizeMb: 1024 }

const startOn =
  (script: URL): StartEngine =>
  ({ onReply, onEnd }) => {
    const worker = new Worker(script, { resourceLimits: LIMITS })
    worker.on('message', (reply: EngineReply) => onReply(reply))
    worker.on('error', onEnd)
    worker.on('exit', () => onEnd(new Error('The engine stopped.')))
    return {
      post: (call) => worker.postMessage(call),
      end: () => worker.terminate(),
      setBusy: (isBusy) => (isBusy ? worker.ref() : worker.unref()),
    }
  }

/** The engine on Node's threads; `script`: what runs on each */
export const createNodePool = ({
  script,
  maxThreads = usualThreads(),
  ...options
}: { script: URL } & Partial<EnginePoolOptions>) =>
  createEnginePool({ ...options, start: startOn(script), maxThreads })
