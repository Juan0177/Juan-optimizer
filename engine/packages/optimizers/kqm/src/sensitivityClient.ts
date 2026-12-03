import { databaseSnapshot, type Snapshot } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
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
  | { error: string }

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
 * The jobs of a sensitivity table (`sensitivityJobs`) in a worker of their own, on a snapshot of
 * the team's part of the database: `base` first, then each job's totals as it finishes, then
 * `end` (with the error when the worker failed, its jobs still to do). Undefined where workers
 * are missing; the returned function stops it.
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
  let worker: Worker
  try {
    // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
    worker = new Worker(new URL('./sensitivity.worker.ts', import.meta.url), {
      type: 'module',
    })
  } catch {
    return undefined
  }
  let ended = false
  const end = (error?: unknown) => {
    if (ended) return
    ended = true
    worker.terminate()
    on.end(error)
  }
  worker.onmessage = ({ data }: MessageEvent<SensitivityResponse>) => {
    if (ended) return
    if ('error' in data) end(new Error(data.error))
    else if ('done' in data) end()
    else if ('index' in data) on.job(data.index, data.totals)
    else on.base(data.base)
  }
  worker.onerror = (event) => {
    event.preventDefault()
    end(new Error(event.message || 'The sensitivity worker could not load.'))
  }
  try {
    worker.postMessage({ snapshot, args, jobs } satisfies SensitivityRequest)
  } catch (error) {
    end(error)
  }
  return () => {
    ended = true
    worker.terminate()
  }
}
