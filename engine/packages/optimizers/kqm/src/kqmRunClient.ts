import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  awakeTimeout,
  beginLargeRun,
  errorFrom,
  steadyWorker,
  WORKER_START_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import {
  TeamOptCancelled,
  TeamOptSettingsError,
} from '@genshin-optimizer/engine/optimizers/team'
import type { Snapshot } from '@genshin-optimizer/engine/team'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { compareTeamKqm, optimizeTeamKqm } from './kqm'
import {
  type KqmReplaySetup,
  kqmBuildWorkers,
  kqmPoolSize,
} from './kqmBuildPool'
import { type KqmMeasuredEnergy, withMeasuredEnergy } from './kqmEnergy'
import type { KqmQuickRun } from './kqmQuickRun'
import { backgroundKqmReplay } from './kqmReplayClient'
import { type KqmTriedArgs, triedKqmRun } from './kqmTriedRun'
import type { KqmResult, KqmRunArgs, KqmStep } from './kqmTypes'

// (juanlab: `from`, `only`, `searchOnly` and `own` too, for the versions that keep their
// teammates' gear)
type Job = Pick<
  KqmRunArgs,
  | 'teamId'
  | 'gender'
  | 'teamOpt'
  | 'attackStates'
  | 'from'
  | 'only'
  | 'searchOnly'
  | 'own'
  | keyof KqmQuickRun
>
type Pick_ = Pick<
  Parameters<typeof compareTeamKqm>[0],
  'characterKey' | 'weapon' | 'sets'
>
/** The written rotation to play; absent: the team's attacks are used as they are */
type Written = { rotation?: Parameters<typeof backgroundKqmReplay>[0] }

type Request = {
  id: number
  job: Job & { rotation?: KqmReplaySetup }
  snapshot: Snapshot
  /** The builders chosen on this device (the worker can't read it) */
  buildThreads?: number
  /** Gear to try on a result: one the worker has (its number), or that of another */
  pick?: Pick_ & { result: number | KqmResult }
  /** A run of a rotation tried, not written (`triedKqmRun`) */
  tried?: Pick<KqmTriedArgs, 'fixed' | 'keepWorkers'>
}
export type KqmWorkerRequest = Request | { cancel: number }
export type KqmWorkerReply =
  | { type: 'ready' }
  | { type: 'unavailable'; message: string }
  | { type: 'step'; id: number; step: KqmStep }
  /** `number`: what the worker calls the result, `dropped`: one it no longer has; `last`: nothing follows */
  | {
      type: 'result'
      id: number
      result?: KqmResult
      number?: number
      dropped?: number
      last: boolean
      /** The Automatic ER worked out for a rotation `tried` (its result is not kept) */
      measured?: KqmMeasuredEnergy
    }
  | ({
      type: 'error'
      id: number
      isCancelled: boolean
      isSettings?: boolean
    } & PostedError)

interface Asked {
  resolve: (result: KqmResult | undefined) => void
  reject: (reason: unknown) => void
  isRun: boolean
  isCancelled?: () => boolean
  onStep?: KqmRunArgs['onStep']
  /** A result that is not the last one */
  onShown?: (result: KqmResult) => void
  onMeasured?: (measured: KqmMeasuredEnergy) => void
}

/** What is asked is cancelled by a function the worker can't call: looked at this often (ms) */
const CANCEL_LOOK_MS = 40
/** A run's worker answers the picks on its result, and is ended after this long without one */
const IDLE_MS = 600_000

class WorkerUnavailable extends Error {}

/** A worker of the page's KQM runs: one run, then the picks on what it found */
class RunWorker {
  readonly asked = new Map<number, Asked>()
  readonly dropped = new Set<number>()
  closed = false
  private readonly worker: SteadyWorker
  private nextId = 0
  private look?: ReturnType<typeof setInterval>
  private idle?: ReturnType<typeof setTimeout>
  private readonly endLate: () => void
  private ready = false

  constructor() {
    try {
      this.worker = steadyWorker(
        () =>
          // @ts-expect-error TS1470 (the app's bundler loads this as an ES module)
          new Worker(new URL('./kqmRun.worker.ts', import.meta.url), {
            type: 'module',
          }),
        { saysReady: true }
      )
    } catch {
      throw new WorkerUnavailable('Workers are missing')
    }
    this.endLate = awakeTimeout(
      () => this.end(new WorkerUnavailable('The KQM worker did not start')),
      WORKER_START_MS
    )
    this.worker.onmessage = ({ data }: MessageEvent<KqmWorkerReply>) =>
      this.answer(data)
    this.worker.onerror = (event) => {
      event.preventDefault()
      this.end(
        errorFrom(
          workerFailure(event, 'The KQM worker failed'),
          this.ready ? Error : WorkerUnavailable
        )
      )
    }
    this.worker.onmessageerror = () =>
      this.end(new Error('Could not read what the KQM worker found'))
    workers.add(this)
  }

  ask(request: Omit<Request, 'id'>, more: Omit<Asked, 'resolve' | 'reject'>) {
    return new Promise<KqmResult | undefined>((resolve, reject) => {
      const id = this.nextId++
      this.asked.set(id, { resolve, reject, ...more })
      clearTimeout(this.idle)
      this.look ??= setInterval(this.dropCancelled, CANCEL_LOOK_MS)
      // (one that this replaces is stopped first)
      this.dropCancelled()
      try {
        if (this.asked.has(id))
          this.worker.postMessage({ ...request, id } satisfies KqmWorkerRequest)
      } catch (error) {
        this.settle(id)?.reject(error)
      }
    })
  }

  private dropCancelled = () => {
    for (const [id, { isCancelled, isRun }] of this.asked) {
      if (!isCancelled?.()) continue
      // (a run holds everything the worker does)
      if (isRun) return this.end(new TeamOptCancelled())
      this.worker.postMessage({ cancel: id } satisfies KqmWorkerRequest)
      this.settle(id)?.reject(new TeamOptCancelled())
    }
  }

  private settle(id: number) {
    const asked = this.asked.get(id)
    this.asked.delete(id)
    if (!this.asked.size) {
      clearInterval(this.look)
      this.look = undefined
      clearTimeout(this.idle)
      if (!this.closed) this.idle = setTimeout(() => this.end(), IDLE_MS)
    }
    return asked
  }

  private answer(reply: KqmWorkerReply) {
    if (reply.type === 'ready') {
      this.ready = true
      this.endLate()
      return
    }
    if (reply.type === 'unavailable')
      return this.end(new WorkerUnavailable(reply.message))
    if (reply.type === 'result' && reply.dropped !== undefined)
      this.dropped.add(reply.dropped)
    // (a run can be over sooner than it is looked at again)
    this.dropCancelled()
    const asked = this.asked.get(reply.id)
    if (!asked) return
    if (reply.type === 'step') void asked.onStep?.(reply.step)
    else if (reply.type === 'error')
      this.settle(reply.id)?.reject(
        reply.isCancelled
          ? new TeamOptCancelled()
          : errorFrom(reply, reply.isSettings ? TeamOptSettingsError : Error)
      )
    else {
      const { result, number, measured } = reply
      if (measured) asked.onMeasured?.(measured)
      if (result && number !== undefined)
        found.set(result, { worker: this, number })
      if (reply.last) this.settle(reply.id)?.resolve(result)
      else if (result) asked.onShown?.(result)
    }
  }

  end(reason: unknown = new TeamOptCancelled()) {
    if (this.closed) return
    this.closed = true
    workers.delete(this)
    clearInterval(this.look)
    clearTimeout(this.idle)
    this.endLate()
    this.worker.terminate()
    for (const { reject } of this.asked.values()) reject(reason)
    this.asked.clear()
  }
}

const workers = new Set<RunWorker>()
/** The workers' results: a pick on one is worked out where it was found, with what its run built */
const found = new WeakMap<KqmResult, { worker: RunWorker; number: number }>()

/** Ends the workers with nothing to do: only the latest run's is kept for its picks */
function endIdleWorkers() {
  for (const worker of workers) if (!worker.asked.size) worker.end()
}
// Dev only: a worker runs the code it was started with, so it is dropped on hot replacement
// @ts-expect-error TS1470
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  () => workers.forEach((worker) => worker.end())
)

const requestOf = (
  { database, teamId }: Pick<KqmRunArgs, 'database' | 'teamId'>,
  job: Omit<Job, 'teamId'>,
  { rotation }: Written,
  snapshot = databaseSnapshot(database, { teamId, artifacts: 'team' })
): Omit<Request, 'id'> => {
  const { database: _, members: __, warnings: ___, ...setup } = rotation ?? {}
  return {
    job: {
      ...job,
      teamId,
      ...(rotation && { rotation: setup as KqmReplaySetup }),
    },
    snapshot,
    buildThreads: kqmPoolSize(),
  }
}

/** The KQM run of a rotation that is tried, not written */
export interface KqmTriedRun {
  result: KqmResult
  /** The settings it was run with: its own Automatic ER in them */
  teamOpt: TeamOpt
  measured?: KqmMeasuredEnergy
}

type TriedArgs = Omit<KqmTriedArgs, 'database' | 'keepWorkers'>

export interface KqmRunner {
  /** Undefined: no builds, or cancelled */
  run: (args: TriedArgs) => Promise<KqmTriedRun | undefined>
  release: () => void
}

/**
 * Runs KQM for one rotation after another in one worker that stays warm between them (a rotation
 * search's), each with its own Automatic ER; nothing is saved. `keepWorkers`: the builders and
 * searches it starts stay warm too, which takes memory from what else goes on.
 */
export function kqmRunner(
  database: ArtCharDatabase,
  keepWorkers = false
): KqmRunner {
  let worker: RunWorker | undefined
  let snapshot: Snapshot | undefined
  let released = false
  const inOwnWorker = async ({
    teamId,
    gender,
    teamOpt,
    attackStates,
    atLeast,
    spaceLimits,
    skipRankings,
    rotation,
    fixed,
    isCancelled,
    onStep,
  }: TriedArgs) => {
    if (!worker || worker.closed) {
      endIdleWorkers()
      worker = new RunWorker()
    }
    snapshot ??= databaseSnapshot(database, { teamId, artifacts: 'team' })
    let measured: KqmMeasuredEnergy | undefined
    const result = await worker.ask(
      {
        ...requestOf(
          { database, teamId },
          {
            gender,
            teamOpt,
            attackStates,
            atLeast,
            spaceLimits,
            skipRankings,
          },
          { rotation: { ...rotation, members: [] } },
          snapshot
        ),
        tried: { fixed, keepWorkers },
      },
      {
        isRun: false,
        isCancelled,
        onStep,
        onMeasured: (own) => {
          measured = own
        },
      }
    )
    return result && { result, measured }
  }
  return {
    run: async (args) => {
      if (released) return undefined
      try {
        const run = await inWorker(
          () => inOwnWorker(args),
          () => triedKqmRun({ ...args, database })
        )
        return (
          run && {
            ...run,
            teamOpt: withMeasuredEnergy(args.teamOpt, run.measured),
          }
        )
      } catch (error) {
        if (error instanceof TeamOptCancelled) return undefined
        throw error
      }
    },
    release: () => {
      released = true
      worker?.end()
    },
  }
}

/** `use` in a worker, or `otherwise` on the page where workers are missing */
async function inWorker<T>(
  use: () => Promise<T>,
  otherwise: () => Promise<T>
): Promise<T> {
  if (typeof Worker === 'undefined') return otherwise()
  try {
    return await use()
  } catch (error) {
    if (!(error instanceof WorkerUnavailable)) throw error
    console.warn('KQM runs on the page:', error)
    return otherwise()
  }
}

let going = 0
const followers = new Set<() => void>()
/** Whether the page has a team's KQM run going (not those of the rotations a search tries) */
export const isKqmRunning = () => going > 0
/** Calls `listener` as one starts or ends; the returned function stops it */
export function followKqmRuns(listener: () => void) {
  followers.add(listener)
  return () => {
    followers.delete(listener)
  }
}
function countRuns(change: number) {
  going += change
  for (const listener of followers) listener()
}

/** `optimizeTeamKqm` in a worker of its own: the page stays free, and doesn't hold the run up */
export async function runTeamKqm(
  args: TeamKqmArgs
): Promise<KqmResult | undefined> {
  countRuns(1)
  const end = beginLargeRun()
  try {
    return await teamKqmInWorker(args)
  } finally {
    end()
    countRuns(-1)
  }
}

type TeamKqmArgs = Job &
  Written &
  Pick<KqmRunArgs, 'database' | 'isCancelled' | 'onStep' | 'onEarly'>

function teamKqmInWorker({
  rotation,
  database,
  isCancelled,
  onStep,
  onEarly,
  ...job
}: TeamKqmArgs): Promise<KqmResult | undefined> {
  return inWorker(
    () => {
      endIdleWorkers()
      return new RunWorker().ask(
        requestOf({ database, teamId: job.teamId }, job, { rotation }),
        { isRun: true, isCancelled, onStep, onShown: onEarly }
      )
    },
    async () => {
      const player = rotation && backgroundKqmReplay(rotation, true)
      try {
        return await optimizeTeamKqm({
          ...job,
          database,
          isCancelled,
          onStep,
          onEarly,
          builders: kqmBuildWorkers,
          replay: player?.replay,
        })
      } finally {
        player?.close()
      }
    }
  )
}

/** `compareTeamKqm` in the worker that found the result, or in a new one once that has ended */
export function pickTeamKqm({
  rotation,
  database,
  isCancelled,
  onStep,
  onPreview,
  result,
  characterKey,
  weapon,
  sets,
  ...job
}: Job &
  Written &
  Pick<KqmRunArgs, 'database' | 'isCancelled' | 'onStep'> &
  Pick<Parameters<typeof compareTeamKqm>[0], 'result' | 'onPreview'> &
  Pick_): Promise<KqmResult | undefined> {
  const pick = { characterKey, weapon, sets }
  return inWorker(
    () => {
      const at = found.get(result)
      const isOpen = at && !at.worker.closed
      if (!isOpen) endIdleWorkers()
      const worker = isOpen ? at.worker : new RunWorker()
      const isThere = isOpen && !worker.dropped.has(at.number)
      return worker.ask(
        {
          ...requestOf({ database, teamId: job.teamId }, job, { rotation }),
          pick: { ...pick, result: isThere ? at.number : result },
        },
        { isRun: false, isCancelled, onStep, onShown: onPreview }
      )
    },
    async () => {
      const player = rotation && backgroundKqmReplay(rotation)
      try {
        return await compareTeamKqm({
          ...job,
          ...pick,
          database,
          result,
          isCancelled,
          onStep,
          onPreview,
          builders: kqmBuildWorkers,
          replay: player?.replay,
        })
      } finally {
        player?.close()
      }
    }
  )
}
