import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { kitModels } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed, KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  databaseSnapshot,
  type Snapshot,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import {
  pooledKqmReplay,
  type KqmReplaySetup as ReplaySetup,
} from './kqmBuildPool'

type ReplayOptions = Parameters<typeof writtenKqmReplay>[0]
type TeamReplayOptions = Parameters<typeof writtenTeamReplay>[0]
type TeamReplaySetup = Omit<
  TeamReplayOptions,
  'database' | 'members' | 'warnings'
>
type TeamReplayInput = Parameters<
  NonNullable<ReturnType<typeof writtenTeamReplay>>
>[0]
export type KqmReplayRequest =
  | {
      type: 'setup'
      snapshot: Snapshot
      /** KQM's replay (`writtenKqmReplay`), else Team optimize's (`writtenTeamReplay`) */
      setup?: ReplaySetup
      team?: TeamReplaySetup
    }
  | {
      type: 'play'
      id: number
      input: Omit<KqmReplayInput & TeamReplayInput, 'calculate'>
    }
export type KqmReplayResponse =
  | { id: number; played?: KqmPlayed }
  | { id: number; error: string }

/** Replays asked of a worker and not answered yet, in every worker */
let replaying = 0
/** A replay worker is playing a rotation (a run's or a pick's) */
export const kqmReplaysBusy = () => replaying > 0

/** Only Full searches with multiple builders share their workers with rotation replays. */
export function backgroundKqmReplay(
  options: ReplayOptions,
  shareBuilders = false
) {
  const { database, members, warnings: __, ...rawSetup } = options
  // Only unsupported members fall back to `teamOpt.attacks`; stripping the rest and `kqm.attacks`
  // avoids cloning multi-MB saved attack arrays into the replay worker.
  const fallbackAttacks: TeamOpt['attacks'] = {}
  for (const { characterKey } of members)
    if (!kitModels[characterKey] && rawSetup.teamOpt.attacks[characterKey])
      fallbackAttacks[characterKey] = rawSetup.teamOpt.attacks[characterKey]
  const kqm = rawSetup.teamOpt.kqm
  const slimKqm = kqm && 'attacks' in kqm ? { ...kqm, attacks: undefined } : kqm
  const setup: ReplaySetup = {
    ...rawSetup,
    teamOpt: {
      ...rawSetup.teamOpt,
      attacks: fallbackAttacks,
      ...(slimKqm !== undefined ? { kqm: slimKqm } : {}),
    },
  }
  const local = writtenKqmReplay(options)
  if (shareBuilders && kqm?.fullSearch && local) {
    const pool = pooledKqmReplay(database, setup, local)
    if (pool)
      return {
        async replay(input: KqmReplayInput) {
          replaying++
          try {
            return await pool.replay(input)
          } finally {
            replaying--
          }
        },
        close: pool.close,
      }
  }
  return backgroundReplay(local, database, setup.teamId, { setup }, true)
}

/**
 * Team optimize's replay of a written rotation (`writtenTeamReplay`) in a worker of its own, on a
 * snapshot of the team's part of the database; on the page where workers are missing
 */
export function backgroundTeamReplay(options: TeamReplayOptions) {
  const { database, members: _, warnings: __, ...team } = options
  return backgroundReplay(
    writtenTeamReplay(options),
    database,
    team.teamId,
    { team },
    false
  )
}

function backgroundReplay<
  Input extends { calculate?: unknown; onPlay?: unknown },
  Played,
>(
  replayOnPage: ((input: Input) => Played) | undefined,
  database: ArtCharDatabase,
  teamId: string,
  setup: { setup?: ReplaySetup; team?: TeamReplaySetup },
  omitTeamAttacks: boolean
) {
  const fallback = { replay: replayOnPage, close: () => {} }
  if (!replayOnPage || typeof Worker === 'undefined') return fallback
  const snapshot = databaseSnapshot(database, {
    teamId,
    ...(omitTeamAttacks ? { omitTeamAttacks: true } : {}),
  })
  let worker: Worker | undefined
  try {
    // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
    worker = new Worker(new URL('./kqmReplay.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.postMessage({
      type: 'setup',
      snapshot,
      ...setup,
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
      resolve: (played: Played | undefined) => void
      reject: (reason: unknown) => void
    }
  >()
  const stop = (reason: unknown) => {
    if (closed) return
    closed = true
    activeWorker.terminate()
    for (const request of requests.values()) request.reject(reason)
    replaying -= requests.size
    requests.clear()
  }
  const settled = (id: number) => {
    const request = requests.get(id)
    if (request && requests.delete(id)) replaying--
    return request
  }
  activeWorker.onmessage = ({ data }: MessageEvent<KqmReplayResponse>) => {
    const request = settled(data.id)
    if (!request) return
    if ('error' in data) request.reject(new Error(data.error))
    else request.resolve(data.played as Played | undefined)
  }
  activeWorker.onerror = (event) => {
    event.preventDefault()
    stop(new Error(event.message || 'The KQM rotation worker could not load.'))
  }
  return {
    replay: (input: Input): Played | Promise<Played | undefined> => {
      if (closed) return Promise.reject(new TeamOptCancelled())
      if (input.calculate || input.onPlay) return replayOnPage(input)
      return new Promise<Played | undefined>((resolve, reject) => {
        const id = nextId++
        requests.set(id, { resolve, reject })
        replaying++
        try {
          activeWorker.postMessage({
            type: 'play',
            id,
            input: input as never,
          } satisfies KqmReplayRequest)
        } catch (error) {
          settled(id)
          reject(error)
        }
      })
    },
    close: () => stop(new TeamOptCancelled()),
  }
}
