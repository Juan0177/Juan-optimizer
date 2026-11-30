import './kqmBuildWorkerEnv'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { teamOptMembers } from './data'
import type { KqmReplayRequest, KqmReplayResponse } from './kqmReplayClient'
import { writtenKqmReplay } from './writtenRotation'

let replay: ReturnType<typeof writtenKqmReplay>
let setupError: string | undefined

self.onmessage = ({ data }: MessageEvent<KqmReplayRequest>) => {
  if (data.type === 'setup') {
    try {
      const { dbIndex, entries } = data.snapshot
      const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
      replay = writtenKqmReplay({
        ...data.setup,
        database,
        members: teamOptMembers(database, data.setup.teamId),
      })
    } catch (error) {
      setupError = String((error as Error)?.message ?? error)
    }
    return
  }
  const { id, input } = data
  try {
    if (setupError !== undefined) throw new Error(setupError)
    self.postMessage({
      id,
      played: replay?.(input),
    } satisfies KqmReplayResponse)
  } catch (error) {
    self.postMessage({
      id,
      error: String((error as Error)?.message ?? error),
    } satisfies KqmReplayResponse)
  }
}
