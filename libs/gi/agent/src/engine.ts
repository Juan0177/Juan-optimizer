import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { AgentProgress } from './catalog'
import { AgentError } from './catalog'
import type { AgentHost } from './context'
import { createAgent } from './createAgent'
import type { EngineCall, EngineReply, PlayerData } from './threads/messages'
import { changesData } from './threads/messages'

const PROGRESS_EVERY_MS = 500

const databaseOf = (data: PlayerData) =>
  new ArtCharDatabase(1, new SandboxStorage(data))

function progressReporter(reply: (message: EngineReply) => void) {
  let last = Number.NEGATIVE_INFINITY
  let furthest = -1
  return (progress: AgentProgress) => {
    const now = performance.now()
    if (now - last < PROGRESS_EVERY_MS || progress.progress <= furthest) return
    last = now
    furthest = progress.progress
    reply({ type: 'progress', progress })
  }
}

/** The other end of an engine pool: answers the calls its thread gets, with the player's data sent */
export function createEngine(
  options: Omit<AgentHost, 'database'>,
  reply: (message: EngineReply) => void
) {
  const host: AgentHost = { ...options, database: databaseOf({}) }
  const agent = createAgent(host)
  return async ({ name, input, agentName, playerData }: EngineCall) => {
    if (playerData) host.database = databaseOf(playerData)
    try {
      const answer = await agent.call(name, input, {
        onProgress: progressReporter(reply),
        agentName,
      })
      reply({
        type: 'answer',
        answer,
        ...(changesData(name) && {
          playerData: Object.fromEntries(host.database.storage.entries),
        }),
      })
    } catch (error) {
      const isCallersFault = error instanceof AgentError
      reply({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
        isCallersFault,
        ...(error instanceof Error &&
          !isCallersFault && {
            fault: { name: error.name, stack: error.stack },
          }),
      })
    }
  }
}
