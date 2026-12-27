import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptMembers,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmReplayRequest, KqmReplayResponse } from './kqmReplayClient'

let replay:
  | ReturnType<typeof writtenKqmReplay>
  | ReturnType<typeof writtenTeamReplay>
let setupError: string | undefined

self.onmessage = ({ data }: MessageEvent<KqmReplayRequest>) => {
  if (data.type === 'setup') {
    replay = undefined
    setupError = undefined
    try {
      const { dbIndex, entries } = data.snapshot
      const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
      if (data.team)
        replay = writtenTeamReplay({
          ...data.team,
          database,
          members: teamOptMembers(database, data.team.teamId),
        })
      else if (data.setup)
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
