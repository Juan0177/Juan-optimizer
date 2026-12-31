import type {
  AgentAnswer,
  AgentProgress,
} from '@genshin-optimizer/gi/agent/catalog'
import type { EngineReply } from '@genshin-optimizer/gi/agent/threads'
import type { AgentWorkerStart } from '../app/agent/workerStart'

/** Whom a team opened from here is said to be from */
// juanlab: il nome di questo sito
const SITE_NAME = 'Juan-optimizer'

/** The engine's script did not come, or may not run here */
export class NotLoaded extends Error {}

interface Running {
  onProgress: (progress: AgentProgress) => void
  resolve: (answer: AgentAnswer) => void
  reject: (error: Error) => void
}

/** The engine on a thread of this page (`makeWorker`), for one calculation at a time */
export function createEngine(
  start: AgentWorkerStart,
  makeWorker: () => Worker
) {
  let worker: Worker | undefined
  let running: Running | undefined

  const end = (error: Error) => {
    worker?.terminate()
    worker = undefined
    running?.reject(error)
    running = undefined
  }

  const begin = () => {
    const begun = makeWorker()
    begun.onmessage = ({ data }: MessageEvent<EngineReply>) => {
      if (!running) return
      const { onProgress, resolve, reject } = running
      if (data.type === 'progress') return onProgress(data.progress)
      running = undefined
      if (data.type === 'answer') resolve(data.answer)
      else reject(new Error(data.message))
    }
    begun.onerror = (event) => {
      event.preventDefault()
      end(
        new NotLoaded(
          'The calculator did not load. Check your connection, then try again.'
        )
      )
    }
    begun.postMessage(start)
    return begun
  }

  return {
    /** Loads it before it is needed */
    warmUp() {
      worker ??= begin()
    },
    /** Gives its memory back; the next calculation starts it again */
    rest() {
      if (!running) end(new Error('Ended'))
    },
    run: (
      tool: string,
      input: unknown,
      onProgress: Running['onProgress'] = () => {}
    ) =>
      new Promise<AgentAnswer>((resolve, reject) => {
        // (a thread in the middle of a calculation hears nothing: it can only be ended)
        if (running) end(new Error('Another calculation took its place'))
        worker ??= begin()
        running = { onProgress, resolve, reject }
        worker.postMessage({ name: tool, input, agentName: SITE_NAME })
      }),
  }
}
