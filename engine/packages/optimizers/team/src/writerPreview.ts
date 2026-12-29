import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  errorFrom,
  steadyWorker,
  workerFailure,
} from '@genshin-optimizer/common/util'
import type {
  EnergyReplay,
  Snapshot,
  TeamDataOverrides,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'
import {
  databaseSnapshot,
  pagesRotation,
  replayWithEnergy,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { BareGear } from './memberTarget'
import type {
  EvaluationSettings,
  ReplaySettings,
  WriterJob,
  WriterMessage,
  WriterReply,
} from './writerJobs'
import { restore, runWriterJob, writerOptions } from './writerJobs'

type Cancelled = () => boolean
let worker: SteadyWorker | undefined
let loaded: Snapshot | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let active: Cancelled | undefined
let tail = Promise.resolve()

function release() {
  worker?.terminate()
  worker = undefined
  loaded = undefined
}

function dispatch(database: ArtCharDatabase, teamId: string, job: WriterJob) {
  const snapshot = databaseSnapshot(database, { teamId })
  const target = (worker ??= steadyWorker(
    () =>
      // @ts-expect-error TS1470: the app's bundler loads this as an ES module.
      new Worker(new URL('./writer.worker.ts', import.meta.url), {
        type: 'module',
      })
  ))
  return new Promise<WriterReply | undefined>((resolve, reject) => {
    target.onmessageerror = () => reject(new Error('Could not read the play'))
    target.onerror = (event) =>
      reject(errorFrom(workerFailure(event, 'Writer worker failed')))
    target.onmessage = ({
      data,
    }: MessageEvent<WriterReply | { failed: PostedError } | undefined>) => {
      if (data && 'failed' in data) reject(errorFrom(data.failed))
      else resolve(data)
    }
    target.postMessage({
      job,
      snapshot: snapshot === loaded ? undefined : snapshot,
    } satisfies WriterMessage)
    loaded = snapshot
  })
}

// One in-flight request keeps sampled plays bounded. Skip superseded edits before cloning.
function submit(
  database: ArtCharDatabase,
  job: WriterJob,
  cancelled: Cancelled
) {
  if (active?.()) worker?.postMessage({ cancel: true } satisfies WriterMessage)
  const work = tail.then(async () => {
    if (cancelled()) return undefined
    // Loading a snapshot equips a starter weapon on an unarmed character. Preserve incomplete drafts.
    const teamId = 'teamId' in job ? job.teamId : job.args.teamId
    const incomplete = database.teams.get(teamId)?.loadoutData.some((slot) => {
      const key = slot && database.teamChars.get(slot.teamCharId)?.key
      return key && !database.chars.get(key)?.equippedWeapon
    })
    if (incomplete || typeof Worker === 'undefined')
      return runWriterJob(database, job, cancelled)
    clearTimeout(idle)
    active = cancelled
    try {
      return await dispatch(database, teamId, job)
    } catch (error) {
      // Workers can be blocked by browser policy or an outdated bundle.
      release()
      if (cancelled()) return undefined
      const reply = await runWriterJob(database, job, cancelled)
      console.warn('A rotation is played on the page:', error)
      return reply
    } finally {
      active = undefined
      idle = setTimeout(release, 15000)
    }
  })
  tail = work.then(
    () => {},
    (error) => console.error('A rotation could not be played:', error)
  )
  return work.then((reply) => (cancelled() ? undefined : reply))
}

type PreviewOptions = WrittenOptions & { current?: never; calculate?: never }

export async function previewRotation(
  args: PreviewOptions,
  cancelled: Cancelled,
  whole = false
) {
  const reply = await submit(
    args.database,
    { type: 'play', args: writerOptions(args), whole },
    cancelled
  )
  if (reply?.type !== 'play') return undefined
  return {
    result: restore(args, reply.result),
    whole: restore(args, reply.whole),
  }
}

export async function previewEnergy(
  args: WrittenOptions,
  energy: ReplaySettings,
  cancelled: Cancelled
): Promise<EnergyReplay | undefined> {
  if (args.current || args.calculate)
    return replayWithEnergy(args, energy, cancelled)
  const reply = await submit(
    args.database,
    { type: 'replay', args: writerOptions(args), energy },
    cancelled
  )
  if (reply?.type !== 'replay' || !reply.result) return undefined
  const played = restore(args, reply.result.played)
  return played && { ...reply.result, played }
}

export async function previewMeasurement(
  args: PreviewOptions,
  fixed: WrittenOptions['burstEvery'],
  cancelled: Cancelled
) {
  const reply = await submit(
    args.database,
    { type: 'measure', args: writerOptions(args), fixed },
    cancelled
  )
  return reply?.type === 'measure' ? reply.result : undefined
}

export async function previewEvaluation(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: EvaluationSettings,
  cancelled: Cancelled,
  overrides?: TeamDataOverrides
) {
  const reply = await submit(
    database,
    { type: 'evaluate', teamId, gender, settings, overrides },
    cancelled
  )
  return reply?.type === 'evaluate' ? reply.evaluation : undefined
}

/** The substats that count for a member with `gear` (`memberSubstats`) */
export async function previewSubstats(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  characterKey: CharacterKey,
  gear: BareGear | undefined,
  cancelled: Cancelled
) {
  const rotation = pagesRotation(database, teamId)
  const assumed =
    rotation !== database.teams.get(teamId)?.teamOpt ? rotation : undefined
  const reply = await submit(
    database,
    { type: 'substats', teamId, gender, characterKey, gear, assumed },
    cancelled
  )
  return reply?.type === 'substats' ? reply.substats : undefined
}

export async function previewFavoniusCrit(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  calculator: Extract<WriterJob, { type: 'favonius' }>['calculator'],
  overrides: TeamDataOverrides,
  cancelled: Cancelled
) {
  const reply = await submit(
    database,
    { type: 'favonius', teamId, gender, calculator, overrides },
    cancelled
  )
  return reply?.type === 'favonius' ? reply.chances : undefined
}
