import { steadyWorker } from '@genshin-optimizer/common/util'
import type { AgentToolDef } from '@genshin-optimizer/gi/agent/catalog'
import { agentTools } from '@genshin-optimizer/gi/agent/catalog'
import type {
  EngineReply,
  PlayerData,
  StartEngine,
} from '@genshin-optimizer/gi/agent/threads'
import { createEnginePool } from '@genshin-optimizer/gi/agent/threads'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { englishTextUrl } from '@genshin-optimizer/gi/i18n'
import type { AgentWorkerStart } from './workerStart'
import { NAMESPACE } from './workerStart'

/** One calculation at a time, and one more where the device has the memory for it */
const LITTLE_MEMORY = 4
const maxThreads = () => {
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number }
  return deviceMemory > LITTLE_MEMORY && navigator.hardwareConcurrency > 4
    ? 2
    : 1
}

const startWorker: StartEngine = ({ onReply, onEnd }) => {
  const worker = steadyWorker(
    () =>
      // @ts-expect-error TS1470: Vite builds this as a module.
      new Worker(new URL('./agent.worker.ts', import.meta.url), {
        type: 'module',
      })
  )
  worker.onmessage = ({ data }: MessageEvent<EngineReply>) => onReply(data)
  worker.onerror = ({ message }) =>
    onEnd(
      new Error(message || 'its calculation could not be loaded: try again')
    )
  const start: AgentWorkerStart = {
    siteUrl: `${location.origin}${location.pathname}`.replace(/\/$/, ''),
    textUrl: new URL(englishTextUrl(NAMESPACE), document.baseURI).href,
  }
  worker.postMessage(start)
  return {
    post: (call) => worker.postMessage(call),
    end: () => worker.terminate(),
  }
}

const GEAR = /^(db_ver$|dbIndex$|dbMeta$|(char|artifact|weapon)_)/
const TEAMS = /^(charMeta|build|buildTc|team|teamchar|optConfig)_/

const readsTeams = (name: string) =>
  Object.values<AgentToolDef>(agentTools).some(
    (tool) => tool.name === name && tool.readsTeams
  )

/** What of the player's a calculation gets: their teams only where they are read */
function playerData(database: ArtCharDatabase, withTeams: boolean): PlayerData {
  return Object.fromEntries(
    database.storage.entries.filter(
      ([key]) => GEAR.test(key) || (withTeams && TEAMS.test(key))
    )
  )
}

/** Counts what changes in the database, so a thread that has it all is not sent it again */
function changesOf(database: ArtCharDatabase) {
  let count = 0
  const counted = () => void count++
  const stops = [
    database.chars,
    database.arts,
    database.weapons,
    database.builds,
    database.buildTcs,
    database.teamChars,
    database.teams,
  ].map((manager) => manager.followAny(counted))
  return {
    count: () => count,
    stop: () => {
      for (const stop of stops) stop()
    },
  }
}

/** The engine on threads of this page, each call with the player's data of that moment */
export function createEngineThreads(
  database: () => ArtCharDatabase,
  start = startWorker
) {
  let followed: { database: ArtCharDatabase } & ReturnType<typeof changesOf>
  const changes = () => {
    const current = database()
    if (followed?.database !== current) {
      followed?.stop()
      followed = { database: current, ...changesOf(current) }
    }
    return followed
  }
  const pool = createEnginePool({
    start,
    maxThreads: maxThreads(),
    playerData: (tool) => {
      const { database, count } = changes()
      const withTeams = readsTeams(tool)
      return {
        version: `${database.dbIndex} ${withTeams} ${count()}`,
        read: () => playerData(database, withTeams),
      }
    },
  })
  return {
    ...pool,
    async close() {
      followed?.stop()
      await pool.close()
    },
  }
}
