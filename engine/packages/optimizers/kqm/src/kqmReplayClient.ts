import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import type { KqmPlayed, KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  databaseSnapshot,
  type Snapshot,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'

type ReplayOptions = Parameters<typeof writtenKqmReplay>[0]
type ReplaySetup = Omit<ReplayOptions, 'database' | 'members' | 'warnings'>
export type KqmReplayRequest =
  | { type: 'setup'; snapshot: Snapshot; setup: ReplaySetup }
  | { type: 'play'; id: number; input: Omit<KqmReplayInput, 'calculate'> }
export type KqmReplayResponse =
  | { id: number; played?: KqmPlayed }
  | { id: number; error: string }

/** One worker per active run, with one database snapshot for all its rotation replays. */
export function backgroundKqmReplay(options: ReplayOptions) {
  const fallback = { replay: writtenKqmReplay(options), close: () => {} }
  if (!fallback.replay || typeof Worker === 'undefined') return fallback
  const { database, members: _, warnings: __, ...setup } = options
  const snapshot = databaseSnapshot(database, { teamId: setup.teamId })
  let worker: Worker | undefined
  try {
    // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
    worker = new Worker(new URL('./kqmReplay.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.postMessage({
      type: 'setup',
      snapshot,
      setup,
    } satisfies KqmReplayRequest)
  } catch {
    worker?.terminate()
    return fallback
  }
  const activeWorker = worker
  let closed = false
  let nextId = 0
  const requests = new Map<
    number,
    {
      resolve: (played: KqmPlayed | undefined) => void
      reject: (reason: unknown) => void
    }
  >()
  const stop = (reason: unknown) => {
    if (closed) return
    closed = true
    activeWorker.terminate()
    for (const request of requests.values()) request.reject(reason)
    requests.clear()
  }
  activeWorker.onmessage = ({ data }: MessageEvent<KqmReplayResponse>) => {
    const request = requests.get(data.id)
    if (!request) return
    requests.delete(data.id)
    if ('error' in data) request.reject(new Error(data.error))
    else request.resolve(data.played)
  }
  activeWorker.onerror = (event) => {
    event.preventDefault()
    stop(new Error(event.message || 'The KQM rotation worker could not load.'))
  }
  return {
    replay: (input: KqmReplayInput) => {
      if (closed) return Promise.reject(new TeamOptCancelled())
      if (input.calculate) return fallback.replay!(input)
      return new Promise<KqmPlayed | undefined>((resolve, reject) => {
        const id = nextId++
        requests.set(id, { resolve, reject })
        try {
          activeWorker.postMessage({
            type: 'play',
            id,
            input,
          } satisfies KqmReplayRequest)
        } catch (error) {
          requests.delete(id)
          reject(error)
        }
      })
    },
    close: () => stop(new TeamOptCancelled()),
  }
}
