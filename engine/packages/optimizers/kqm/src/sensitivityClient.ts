import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  errorFrom,
  steadyWorker,
  workerFailure,
} from '@genshin-optimizer/common/util'
import { databaseSnapshot, type Snapshot } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmWorkersBusy, releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import { kqmBuildersBusy, releaseKqmBuilders } from './kqmBuildPool'
import { kqmReplaysBusy } from './kqmReplayClient'
import type {
  SensitivityArgs,
  SensitivityJob,
  SensitivityTotals,
} from './sensitivityJobs'

export interface SensitivityRequest {
  snapshot: Snapshot
  args: SensitivityArgs
  jobs: readonly SensitivityJob[]
}
export type SensitivityResponse =
  | { base: number | undefined }
  | { index: number; totals: SensitivityTotals }
  | { done: true }
  | { error: PostedError }

/** The team's part of the database, with the result's artifacts and weapons (whoever has them) */
export function sensitivitySnapshot(
  database: ArtCharDatabase,
  { teamId, subject }: SensitivityArgs
): Snapshot {
  return databaseSnapshot(database, {
    teamId,
    ...('result' in subject
      ? {
          extraArtifactIds: Object.values(subject.result.builds).flatMap(
            (build) => Object.values(build ?? {})
          ),
          extraWeaponIds: Object.values(subject.result.weapons ?? {}),
        }
      : {}),
  })
}

/**
 * What the jobs read of a result and its settings: sending all of it (rankings, a rotation's
 * attacks two or three times over) holds the page up
 */
export function sensitivityArgs({
  teamOpt: { kqm, ...settings },
  subject,
  ...args
}: SensitivityArgs): SensitivityArgs {
  const ownAttacks =
    'kqm' in subject ? subject.kqm.played?.attacks : subject.result.attacks
  const { attacks: _, ...kqmSettings } = kqm ?? {}
  return {
    ...args,
    teamOpt: {
      ...settings,
      ...(ownAttacks && { attacks: {} }),
      ...(kqm && { kqm: kqmSettings as typeof kqm }),
    },
    subject:
      'kqm' in subject
        ? {
            kqm: {
              builds: subject.kqm.builds,
              constellations: subject.kqm.constellations,
              ...(subject.kqm.played && {
                played: {
                  attacks: subject.kqm.played.attacks,
                  rotationTime: subject.kqm.played.rotationTime,
                  exactTime: subject.kqm.played.exactTime,
                  energy: subject.kqm.played.energy,
                  energyRotationTime: subject.kqm.played.energyRotationTime,
                },
              }),
            },
          }
        : {
            result: {
              builds: subject.result.builds,
              weapons: subject.result.weapons,
              attackStates: subject.result.attackStates,
              attacks: subject.result.attacks,
            },
          },
  }
}

/** How often a table looks whether a KQM run's or pick's workers are busy */
const LOOK_MS = 500

/**
 * The jobs of a sensitivity table (`sensitivityJobs`) in a worker of their own, on a snapshot of
 * the team's part of the database: `base` first, then each job's totals as it finishes, then
 * `end` (with the error when the worker failed, its jobs still to do). Undefined where workers
 * are missing; the returned function stops it. Never beside a KQM run's or pick's busy workers
 * (one more worker beside them can run the tab out of memory: every worker's heap shares one
 * ~4 GB cage in Chrome): it starts once they have been idle a whole look, ending them first (kept
 * a while for the next pick), and steps aside when they are busy again, its jobs left going on
 * from where it stopped.
 */
export function backgroundSensitivity(
  database: ArtCharDatabase,
  args: SensitivityArgs,
  jobs: readonly SensitivityJob[],
  on: {
    base: (total: number | undefined) => void
    job: (index: number, totals: SensitivityTotals) => void
    end: (error?: unknown) => void
  }
): (() => void) | undefined {
  if (typeof Worker === 'undefined') return undefined
  const snapshot = sensitivitySnapshot(database, args)
  let worker: SteadyWorker | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let ended = false
  /** The jobs done (a worker started again goes on from there) */
  let done = 0
  let idleBefore = false
  const stop = () => {
    ended = true
    clearTimeout(timer)
    worker?.terminate()
  }
  const end = (error?: unknown) => {
    if (ended) return
    stop()
    on.end(error)
  }
  const runBusy = () =>
    kqmWorkersBusy() || kqmBuildersBusy() || kqmReplaysBusy()
  /** False when no worker could be made */
  const spawn = () => {
    releaseKqmWorkers(0)
    releaseKqmBuilders(0)
    let started: SteadyWorker
    try {
      started = steadyWorker(
        () =>
          // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
          new Worker(new URL('./sensitivity.worker.ts', import.meta.url), {
            type: 'module',
          })
      )
    } catch {
      return false
    }
    worker = started
    const from = done
    started.onmessage = ({ data }: MessageEvent<SensitivityResponse>) => {
      if (ended || worker !== started) return
      if ('error' in data) end(errorFrom(data.error))
      else if ('done' in data) end()
      else if ('index' in data) {
        done = from + data.index + 1
        on.job(from + data.index, data.totals)
      } else if (from === 0) on.base(data.base)
    }
    started.onerror = (event) => {
      event.preventDefault()
      if (worker !== started) return
      end(
        errorFrom(
          workerFailure(event, 'The sensitivity worker could not load.')
        )
      )
    }
    try {
      started.postMessage({
        snapshot,
        args: sensitivityArgs(args),
        jobs: jobs.slice(from),
      } satisfies SensitivityRequest)
    } catch (error) {
      end(error)
    }
    return true
  }
  const look = () => {
    if (ended) return
    const busy = runBusy()
    if (busy && worker) {
      worker.terminate()
      worker = undefined
    } else if (!busy && !worker && idleBefore && !spawn())
      return end(new Error('The sensitivity worker could not start.'))
    idleBefore = !busy
    timer = setTimeout(look, LOOK_MS)
  }
  look()
  return stop
}
