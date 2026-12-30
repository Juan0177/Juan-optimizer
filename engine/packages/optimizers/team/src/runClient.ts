import type { SteadyWorker } from '@genshin-optimizer/common/util'
import {
  awakeTimeout,
  errorFrom,
  steadyWorker,
  WORKER_START_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamOptPickReply, TeamOptPickRequest } from './pickClient'
import type { PostedFailure } from './postedFailure'
import { failureFrom } from './postedFailure'
import type { TeamOptStatus } from './runSolver'
import type { TeamOptRunJob, TeamOptRunUpdates } from './runTeam'
import type {
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptResult,
} from './solveTypes'
import { TeamOptCancelled } from './solveTypes'

/**
 * A member's rankings as the worker posts them: its sets left out only when `setOptions` carried
 * them already (the page puts those back); the set rankings can stop before a member
 */
export function optionsReply(
  characterKey: CharacterKey,
  options: TeamOptMemberOptions,
  setsSent: ReadonlySet<CharacterKey>
): TeamOptWorkerReply {
  return {
    type: 'options',
    characterKey,
    options: setsSent.has(characterKey) ? { ...options, sets: [] } : options,
  }
}

export type TeamOptWorkerRequest = TeamOptRunJob & {
  dbIndex: ArtCharDatabase['dbIndex']
  entries: Record<string, string>
  useSavedAttacks?: boolean
  visible?: boolean
}

export type TeamOptWorkerMessage =
  | TeamOptWorkerRequest
  | TeamOptPickRequest
  | { type: 'visibility'; visible: boolean }

export type TeamOptWorkerReply =
  | TeamOptPickReply
  | { type: 'ready' }
  | { type: 'progress'; status: TeamOptStatus }
  | { type: 'result'; result: TeamOptResult }
  | {
      type: 'options' | 'setOptions'
      characterKey: CharacterKey
      options: TeamOptMemberOptions
    }
  | { type: 'gearComparisons'; comparisons: TeamOptGearComparison[] }
  | { type: 'done' }
  | { type: 'unavailable'; message: string }
  | PostedFailure

/**
 * Posts a run's progress until `stop`: on a timer, and at the run's steps, since a search on the
 * worker's own thread leaves the timer no turn
 */
export function progressReports(
  status: TeamOptStatus,
  post: (reply: TeamOptWorkerReply) => void
) {
  let last = Number.NEGATIVE_INFINITY
  const report = () => {
    last = performance.now()
    post({ type: 'progress', status })
  }
  let timer: ReturnType<typeof setInterval> | undefined = setInterval(
    report,
    300
  )
  return {
    atStep() {
      if (timer !== undefined && performance.now() - last >= 50) report()
    },
    stop() {
      clearInterval(timer)
      timer = undefined
    },
  }
}

export class TeamOptWorkerUnavailable extends Error {}

/** Finished workers stay warm for the next runs (memo, GPU device, pipelines, solver pool) */
const IDLE_WORKER_MS = 120_000
const warmWorkers: SteadyWorker[] = []
let mostWarm = 1
let warmTimer: ReturnType<typeof setTimeout> | undefined
/** How many stay warm: as many as there are runs at once */
export function keepTeamOptWorkers(count: number) {
  mostWarm = count
  endWarmWorkers(count)
}
function endWarmWorkers(left = 0) {
  while (warmWorkers.length > left) warmWorkers.shift()?.terminate()
}
/** Gives back the worker that works out picks, when it has nothing to do (`pickClient`) */
let lentWorker: (() => SteadyWorker | undefined) | undefined
export function lendWorker(giveBack: typeof lentWorker) {
  lentWorker = giveBack
}

/** The warm worker, else a new one (`forPick`: the one of the picks is asking) */
export function takeWorker(forPick = false): SteadyWorker {
  clearTimeout(warmTimer)
  const warm = warmWorkers.pop()
  if (warm) return warm
  const lent = forPick ? undefined : lentWorker?.()
  if (lent) return lent
  return steadyWorker(
    () =>
      // @ts-expect-error TS1470: the app's bundler loads this library as a module.
      new Worker(new URL('./teamOpt.worker.ts', import.meta.url), {
        type: 'module',
      }),
    { saysReady: true }
  )
}

export function releaseWorker(worker: SteadyWorker) {
  worker.onmessage = null
  worker.onerror = null
  worker.onmessageerror = null
  warmWorkers.push(worker)
  endWarmWorkers(mostWarm)
  clearTimeout(warmTimer)
  warmTimer = setTimeout(endWarmWorkers, IDLE_WORKER_MS)
}

/** Drop any pooled worker immediately (used by tests and hot module replacement). */
export function disposeTeamOptWorkerPool() {
  lentWorker?.()?.terminate()
  clearTimeout(warmTimer)
  endWarmWorkers()
}
// @ts-expect-error TS1470: the app's bundler loads this library as a module.
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  disposeTeamOptWorkerPool
)

/** A job with what a worker needs of the database: the team, and the inventory or the gear shown */
export function withDatabase<
  T extends Pick<TeamOptRunJob, 'teamId' | 'teamOpt' | 'refreshFrom'>,
>(database: ArtCharDatabase, job: T) {
  const { refreshFrom } = job
  const { entries } = databaseSnapshot(
    database,
    refreshFrom
      ? {
          teamId: job.teamId,
          extraArtifactIds: Object.values(refreshFrom.builds).flatMap((build) =>
            Object.values(build ?? {})
          ),
          extraWeaponIds: Object.values(refreshFrom.weapons),
        }
      : { teamId: job.teamId, artifacts: 'all', allEquipment: true }
  )
  // The saved timeline must remain intact for gear rules, even with a different job timeline.
  const useSavedAttacks =
    !!entries[job.teamId] &&
    database.teams.get(job.teamId)?.teamOpt?.attacks === job.teamOpt.attacks
  return {
    ...job,
    ...(useSavedAttacks && {
      useSavedAttacks,
      teamOpt: { ...job.teamOpt, attacks: {} },
    }),
    dbIndex: database.dbIndex,
    entries,
    visible:
      typeof document === 'undefined'
        ? true
        : document.visibilityState === 'visible',
  }
}

/** One worker prepares, searches and ranks a run. Stopping it also stops its solver workers. */
export function startTeamOptWorker(
  database: ArtCharDatabase,
  job: TeamOptRunJob,
  {
    onResult,
    onOptions,
    onSetOptions,
    onGearComparisons,
    onProgress,
  }: TeamOptRunUpdates & { onProgress: (status: TeamOptStatus) => void }
) {
  let worker: SteadyWorker
  try {
    worker = takeWorker()
  } catch (error) {
    throw new TeamOptWorkerUnavailable(
      `Could not start Team Optimize worker: ${error}`
    )
  }
  let finish: (error?: Error, keepWarm?: boolean) => void
  const done = new Promise<void>((resolve, reject) => {
    const sets = new Map<CharacterKey, TeamOptMemberOptions['sets']>()
    let comparisons: TeamOptGearComparison[] = []
    let ready = false
    let finished = false
    const endStartup = awakeTimeout(
      () =>
        finish(
          new TeamOptWorkerUnavailable('Team Optimize worker did not start')
        ),
      WORKER_START_MS
    )
    const onVisChange = () => {
      if (finished || typeof document === 'undefined') return
      try {
        worker.postMessage({
          type: 'visibility',
          visible: document.visibilityState === 'visible',
        } satisfies TeamOptWorkerMessage)
      } catch {}
    }
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onVisChange)
    finish = (error, keepWarm = false) => {
      if (finished) return
      finished = true
      endStartup()
      if (typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onVisChange)
      if (keepWarm) releaseWorker(worker)
      else worker.terminate()
      if (error) reject(error)
      else resolve()
    }
    worker.onerror = (event) => {
      event.preventDefault()
      finish(
        errorFrom(
          workerFailure(event, 'Team Optimize worker failed'),
          ready ? Error : TeamOptWorkerUnavailable
        )
      )
    }
    worker.onmessageerror = () =>
      finish(new Error('Could not read Team Optimize result'))
    worker.onmessage = ({ data }: MessageEvent<TeamOptWorkerReply>) => {
      if (finished) return
      switch (data.type) {
        case 'ready':
          ready = true
          endStartup()
          break
        case 'progress':
          onProgress(data.status)
          break
        case 'result':
          onResult(data.result)
          break
        case 'options':
          onOptions(data.characterKey, {
            ...data.options,
            sets: sets.get(data.characterKey) ?? data.options.sets,
          })
          sets.delete(data.characterKey)
          break
        case 'setOptions':
          sets.set(data.characterKey, data.options.sets)
          onSetOptions?.(data.characterKey, data.options)
          break
        case 'gearComparisons':
          comparisons = [...comparisons, ...data.comparisons]
          onGearComparisons?.(comparisons)
          break
        case 'done':
          finish(undefined, true)
          break
        case 'unavailable':
          finish(new TeamOptWorkerUnavailable(data.message))
          break
        case 'requirements':
        case 'sets':
        case 'slots':
          finish(failureFrom(data), true)
          break
        case 'error':
          finish(failureFrom(data))
          break
      }
    }
    try {
      worker.postMessage(
        withDatabase(database, job) satisfies TeamOptWorkerRequest
      )
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)))
    }
  })
  return { done, stop: () => finish(new TeamOptCancelled(), false) }
}
