import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  errorFrom,
  steadyWorker,
  workerFailure,
} from '@genshin-optimizer/common/util'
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
import { yieldTask } from '@genshin-optimizer/gi/solver'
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
  | { id: number; error: PostedError }

/** Replays asked of a worker and not answered yet, in every worker */
let replaying = 0
/** A replay worker is playing a rotation (a run's or a pick's) */
export const kqmReplaysBusy = () => replaying > 0

/** A kept worker is ended after this long without a replay (ms) */
const IDLE_MS = 30_000
let idleWorker: SteadyWorker | undefined
let idleEnd: ReturnType<typeof setTimeout> | undefined
function endIdleWorker() {
  clearTimeout(idleEnd)
  idleWorker?.terminate()
  idleWorker = undefined
}
function keepIdleWorker(worker: SteadyWorker) {
  endIdleWorker()
  worker.onmessage = null
  worker.onerror = null
  idleWorker = worker
  idleEnd = setTimeout(endIdleWorker, IDLE_MS)
}
function replayWorker(): SteadyWorker {
  const kept = idleWorker
  idleWorker = undefined
  clearTimeout(idleEnd)
  return (
    kept ??
    steadyWorker(
      () =>
        // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
        new Worker(new URL('./kqmReplay.worker.ts', import.meta.url), {
          type: 'module',
        })
    )
  )
}
// Dev only: a worker runs the code it was started with, so it is dropped on hot replacement
// @ts-expect-error TS1470
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  endIdleWorker
)

/**
 * `shareBuilders`: a run's builders play the rotation too, where there are several of them.
 * `keepWorker`: as `backgroundTeamReplay`'s
 */
export function backgroundKqmReplay(
  options: ReplayOptions,
  shareBuilders = false,
  keepWorker = false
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
  if (shareBuilders && local) {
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
  return backgroundReplay(
    local,
    database,
    setup.teamId,
    { setup },
    { omitTeamAttacks: true, keepWorker }
  )
}

/**
 * Team optimize's replay of a written rotation (`writtenTeamReplay`) in a worker of its own, on a
 * snapshot of the team's part of the database; on the page where workers are missing.
 * `keepWorker`: once closed, its worker waits for the next replay (one of many rotations tried).
 */
export function backgroundTeamReplay(
  options: TeamReplayOptions,
  keepWorker = false
) {
  const { database, members: _, warnings: __, ...team } = options
  return backgroundReplay(
    writtenTeamReplay(options),
    database,
    team.teamId,
    { team },
    { keepWorker }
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
  {
    omitTeamAttacks,
    keepWorker,
  }: { omitTeamAttacks?: boolean; keepWorker?: boolean }
) {
  const fallback = { replay: replayOnPage, close: () => {} }
  if (!replayOnPage || typeof Worker === 'undefined') return fallback
  const snapshot = databaseSnapshot(database, {
    teamId,
    ...(omitTeamAttacks ? { omitTeamAttacks: true } : {}),
  })
  let worker: SteadyWorker | undefined
  try {
    worker = replayWorker()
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
  let answered = false
  /** The worker's file did not load */
  let onPage = false
  let nextId = 0
  const requests = new Map<
    number,
    {
      input: Input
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
  const playOnPage = async () => {
    onPage = true
    activeWorker.terminate()
    for (const [id, { input, resolve, reject }] of requests) {
      await yieldTask()
      // (closed meanwhile)
      if (!settled(id)) return
      try {
        resolve(replayOnPage(input))
      } catch (error) {
        reject(error)
      }
    }
  }
  const settled = (id: number) => {
    const request = requests.get(id)
    if (request && requests.delete(id)) replaying--
    return request
  }
  activeWorker.onmessage = ({ data }: MessageEvent<KqmReplayResponse>) => {
    answered = true
    const request = settled(data.id)
    if (!request) return
    if ('error' in data) request.reject(errorFrom(data.error))
    else request.resolve(data.played as Played | undefined)
  }
  activeWorker.onerror = (event) => {
    event.preventDefault()
    const failure = errorFrom(
      workerFailure(event, 'The KQM rotation worker could not load.')
    )
    if (answered || event.message) return stop(failure)
    console.warn('A rotation is played on the page:', failure)
    void playOnPage()
  }
  return {
    replay: (input: Input): Played | Promise<Played | undefined> => {
      if (closed) return Promise.reject(new TeamOptCancelled())
      if (onPage || input.calculate || input.onPlay) return replayOnPage(input)
      return new Promise<Played | undefined>((resolve, reject) => {
        const id = nextId++
        requests.set(id, { input, resolve, reject })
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
    close: () => {
      if (closed) return
      // (one that is still playing holds up the next)
      if (!keepWorker || requests.size || onPage)
        return stop(new TeamOptCancelled())
      closed = true
      keepIdleWorker(activeWorker)
    },
  }
}
