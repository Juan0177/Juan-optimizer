import { type DbSlot, SandboxStorage } from '@genshin-optimizer/common/database'
import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  deviceMemoryGb,
  errorFrom,
  steadyWorker,
  WORKER_AGAIN_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import type {
  KqmPlayed,
  KqmReplayInput,
  Snapshot,
  SnapshotScope,
  TeamSetup,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import {
  databaseSnapshot,
  joinedKqmPlay,
  kqmPlayParts,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  KqmSearchCancelled,
  kqmWorkersBusy,
  yieldTask,
} from '@genshin-optimizer/gi/solver'
import {
  type InvestChanges,
  type InvestJob,
  investmentEvaluator,
} from './investment'
import type { InvestResult } from './investmentResult'
import type { KqmBuilder, KqmBuildSettings, KqmBuiltProblem } from './kqmBuild'
import { createKqmBuilder } from './kqmBuild'
import type { Sent } from './kqmBuildSent'
import { PLAYS_SENT, Recent, SETUPS_SENT } from './kqmBuildSent'
import type { KqmBuilders } from './kqmTypes'

export type KqmReplaySetup = Omit<
  Parameters<typeof writtenKqmReplay>[0],
  'database' | 'members' | 'warnings'
>
type PlayInput = Omit<KqmReplayInput, 'calculate' | 'onPlay'>

export type KqmBuildCommand =
  | {
      type: 'play'
      id: number
      key: string
      runId: number
      setup?: KqmReplaySetup
      input: PlayInput
    }
  | {
      type: 'data'
      /** Which copy of the database it is (`snapshot`) */
      key: string
      dbIndex: DbSlot
      entries: Record<string, string>
    }
  | {
      type: 'build'
      id: number
      key: string
      setup: Sent<TeamSetup>
      attacks: Sent<TeamOpt['attacks']>
      settings: Omit<KqmBuildSettings, 'attacks'>
    }
  | {
      type: 'invest'
      id: number
      key: string
      runId: number
      base?: InvestJob
      changes: InvestChanges
    }
  | { type: 'releaseInvestment'; runId: number }
export type KqmBuildReply =
  /** It has loaded */
  | { type: 'ready' }
  | { type: 'played'; id: number; played?: KqmPlayed }
  | { type: 'built'; id: number; built?: KqmBuiltProblem }
  | { type: 'invested'; id: number; result?: InvestResult }
  | { type: 'missing'; id: number }
  | ({ type: 'error'; id: number } & PostedError)

interface BuildJob {
  kind: 'build'
  id: number
  snapshot: Snapshot
  setup: TeamSetup
  settings: KqmBuildSettings
  /** Builds it here */
  inline: KqmBuilder
  isCancelled: () => boolean
  retried?: boolean
  resolve: (built: KqmBuiltProblem | undefined) => void
  reject: (e: unknown) => void
}
interface InvestPoolJob {
  kind: 'invest'
  id: number
  runId: number
  snapshot: Snapshot
  base: InvestJob
  changes: InvestChanges
  evaluate: ReturnType<typeof investmentEvaluator>
  isCancelled: () => boolean
  retried?: boolean
  resolve: (result: InvestResult | undefined) => void
  reject: (e: unknown) => void
}
interface ReplayJob {
  kind: 'play'
  id: number
  runId: number
  snapshot: Snapshot
  setup: KqmReplaySetup
  input: PlayInput
  fallback: () => KqmPlayed
  isCancelled: () => boolean
  retried?: boolean
  resolve: (result: KqmPlayed | undefined) => void
  reject: (e: unknown) => void
}
type PoolJob = BuildJob | InvestPoolJob | ReplayJob

interface Slot {
  worker: SteadyWorker
  /** Until then its jobs go to the builders that have loaded */
  ready: boolean
  /** The database copy it has */
  key?: string
  /** What of a run's builds it has */
  setups: Recent<true>
  plays: Recent<true>
  replayId?: number
  investmentId?: number
  /** The jobs it was sent, in their order (a second one only as in `nextBehind`) */
  jobs: PoolJob[]
  /** The last one sent is its rotation's first */
  first?: boolean
}

let slots: Slot[] = []
let failed = false
const queue: PoolJob[] = []
let nextId = 1
const numbers = new WeakMap<object, number>()
const numberOf = (x: object) => {
  let number = numbers.get(x)
  if (number === undefined) numbers.set(x, (number = nextId++))
  return number
}
let idleTimer: ReturnType<typeof setTimeout> | undefined
let inlineRunning = false
/** Unused builders are dropped after this long */
const IDLE_MS = 30_000

const cores = () => globalThis.navigator?.hardwareConcurrency || 4
/**
 * The most builders one can choose: Chrome shares one 4 GB V8 pointer-compression cage across
 * the page and every dedicated worker (search workers and the replay worker run beside builders),
 * so cap builders at 4 on 8 GB+ devices (2 on 4 GB, 1 below) to prevent renderer OOM crashes.
 */
export const kqmBuildThreadsMax = () => {
  const memory = deviceMemoryGb() ?? 8
  const cap = memory >= 8 ? 4 : memory >= 4 ? 2 : 1
  return Math.max(1, Math.min(cores() - 1, cap))
}
// (they play the rotation too, and leave room for the set searches)
export function kqmBuildThreadsAuto() {
  return Math.max(1, Math.min(cores() - 2, kqmBuildThreadsMax(), 3))
}
const THREADS_KEY = 'kqm_build_threads'
let givenThreads: number | undefined
/** The builders chosen on the page, in its run's worker (which has no storage to read them from) */
export function giveKqmBuildThreads(threads: number | undefined) {
  givenThreads = threads
}
/** The builders chosen on this device (undefined: `kqmBuildThreadsAuto`) */
export function kqmBuildThreads(): number | undefined {
  if (givenThreads) return givenThreads
  try {
    const n = Number(globalThis.localStorage?.getItem(THREADS_KEY))
    return Number.isInteger(n) && n > 0 ? n : undefined
  } catch {
    return undefined
  }
}
/** Chooses the builders on this device (undefined: automatic); the next run uses them */
export function setKqmBuildThreads(threads: number | undefined) {
  try {
    if (threads === undefined) globalThis.localStorage?.removeItem(THREADS_KEY)
    else globalThis.localStorage?.setItem(THREADS_KEY, String(threads))
  } catch {
    // (no storage: automatic)
  }
  // (idle ones are replaced at the next run; a run going on keeps its own)
  if (!kqmBuildersBusy()) dropBuilders()
}
// Dev only: workers run the code they were started with, so drop them on hot replacement
// (this library is typed as CommonJS; the app's bundler and the tests load it as a module)
// @ts-expect-error TS1470
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  () => dropBuilders()
)

/** The builders of a run here (its worker has them from the page, which knows how much it holds) */
export function kqmPoolSize() {
  return Math.min(
    kqmBuildThreadsMax(),
    kqmBuildThreads() ?? kqmBuildThreadsAuto()
  )
}
// Investment jobs run the search inline in each builder, without a separate search pool.
function investPoolSize() {
  return Math.min(
    kqmBuildThreadsMax(),
    kqmBuildThreads() ?? Math.max(1, cores() - 2)
  )
}
const workersUsable = () => !failed && typeof Worker !== 'undefined'

/** How many investment evaluations can execute concurrently across the warm worker pool */
export function kqmInvestmentConcurrency() {
  return workersUsable() ? investPoolSize() : 1
}

function dropBuilders() {
  for (const slot of slots) slot.worker.terminate()
  slots = []
}

/**
 * Unused builders dropped, unless a run's searches still go on: the run then asks for problems
 * again, and builders started anew beside its busy search workers crashed the tab (out of memory)
 */
function dropIdleBuilders() {
  if (kqmWorkersBusy()) idleTimer = setTimeout(dropIdleBuilders, IDLE_MS)
  else if (!kqmBuildersBusy()) dropBuilders()
}

/** Terminate excess idle workers beyond `maxSlots` to immediately reclaim V8 cage memory. */
function trimIdleBuilders(maxSlots: number) {
  for (let i = slots.length - 1; i >= maxSlots; i--) {
    if (slots[i].jobs.length) continue
    slots[i].worker.terminate()
    slots.splice(i, 1)
  }
}

/** Problems are queued or being built */
export function kqmBuildersBusy() {
  return queue.length > 0 || slots.some((s) => s.jobs.length)
}

/**
 * Starts a run's builders ahead of its first problem: each loads the whole calculation first, and
 * a run that starts one when it needs it waits for that
 */
export function prepareKqmBuilders() {
  clearTimeout(idleTimer)
  if (!workersUsable()) return
  try {
    startBuilders(kqmPoolSize())
  } catch {
    buildersBroke()
  }
}

/** Ends the builders once a run is over, after `afterMs` unused (what they hold is large) */
export function releaseKqmBuilders(afterMs = 0) {
  clearTimeout(idleTimer)
  if (kqmBuildersBusy()) {
    if (afterMs <= 0) trimIdleBuilders(0)
    idleTimer = setTimeout(() => releaseKqmBuilders(afterMs), 1000)
  } else if (afterMs > 0) idleTimer = setTimeout(dropBuilders, afterMs)
  else dropBuilders()
}

/**
 * A run's problem builder: `build` gives a problem as `createKqmBuilder`'s would here, built in a
 * worker. The database is copied when the first problem is asked for.
 */
export function kqmProblemBuilder(
  database: ArtCharDatabase,
  isCancelled: () => boolean
) {
  let copy: Snapshot | undefined
  let copyTeamId: string | undefined
  let own: KqmBuilder | undefined
  const inline: KqmBuilder = (setup, settings) => {
    own ??= createKqmBuilder(database)
    return own(setup, settings)
  }
  return {
    build(
      setup: TeamSetup,
      settings: KqmBuildSettings
    ): Promise<KqmBuiltProblem | undefined> {
      const { teamId } = setup
      clearTimeout(idleTimer)
      if (!workersUsable())
        return inlineBuild(inline, setup, settings, isCancelled)
      if (!copy || copyTeamId !== teamId) {
        copy = databaseSnapshot(database, {
          teamId,
          artifacts: 'team',
          omitTeamAttacks: true,
        })
        copyTeamId = teamId
      }
      const snapshot = copy
      return new Promise((resolve, reject) => {
        queue.push({
          kind: 'build',
          id: nextId++,
          snapshot,
          setup,
          settings,
          inline,
          isCancelled,
          resolve,
          reject,
        })
        schedule(kqmPoolSize())
      })
    },
  }
}

/** Install the baseline once on each participating slot and send only state changes afterwards. */
export function createInvestmentRun(
  database: ArtCharDatabase,
  job: InvestJob,
  cancelled: () => boolean = () => false
) {
  const runId = nextId++
  let closed = false
  const isCancelled = () => closed || cancelled()
  const scope: SnapshotScope =
    job.mode === 'kqm'
      ? { teamId: job.teamId, artifacts: 'team', omitTeamAttacks: true }
      : {
          teamId: job.teamId,
          artifacts: 'team',
          extraArtifactIds: Object.values(job.result.builds).flatMap((b) =>
            Object.values(b ?? {})
          ),
          extraWeaponIds: Object.values(job.result.weapons ?? {}),
        }
  const snapshot = databaseSnapshot(database, scope)
  let inline: ReturnType<typeof investmentEvaluator> | undefined
  const evaluate = (changes: InvestChanges) => {
    // A missing worker and a normal worker must see the same team, even if the
    // user has edited the live database since the comparison started.
    inline ??= investmentEvaluator(
      new ArtCharDatabase(
        snapshot.dbIndex,
        new SandboxStorage(snapshot.entries)
      ),
      job,
      isCancelled
    )
    return inline(changes)
  }
  return {
    key: snapshot.key,
    async evaluate(changes: InvestChanges): Promise<InvestResult | undefined> {
      if (isCancelled()) throw new TeamOptCancelled()
      if (!workersUsable()) return inlineInvest(evaluate, changes, isCancelled)
      return new Promise((resolve, reject) => {
        queue.push({
          kind: 'invest',
          id: nextId++,
          runId,
          snapshot,
          base: job,
          changes,
          evaluate,
          isCancelled,
          resolve,
          reject,
        })
        schedule(investPoolSize())
      })
    },
    close() {
      if (closed) return
      closed = true
      inline = undefined
      cancelRun('invest', runId)
      for (const slot of slots) {
        if (slot.investmentId !== runId) continue
        slot.investmentId = undefined
        slot.worker.postMessage({
          type: 'releaseInvestment',
          runId,
        } satisfies KqmBuildCommand)
      }
    },
  }
}

export async function runInvestmentInPool(
  database: ArtCharDatabase,
  job: InvestJob,
  isCancelled?: () => boolean
) {
  const run = createInvestmentRun(database, job, isCancelled)
  try {
    return await run.evaluate({ cons: job.cons })
  } finally {
    run.close()
  }
}

/**
 * Builders for the work waiting, up to `limit`: each new one is a whole JavaScript engine, and one
 * started while a run's other workers fill the renderer's memory can crash the tab
 */
const neededBuilders = (limit: number) =>
  Math.min(limit, slots.filter((s) => s.jobs.length).length + queue.length)

function schedule(limit: number) {
  clearTimeout(idleTimer)
  if (!workersUsable()) return void runInline()
  try {
    trimIdleBuilders(limit)
    startBuilders(neededBuilders(limit))
  } catch {
    return buildersBroke()
  }
  dispatch()
}

/** A run's replay on its builders: several plays at once, and problems built beside them */
export function pooledKqmReplay(
  database: ArtCharDatabase,
  setup: KqmReplaySetup,
  fallback: NonNullable<ReturnType<typeof writtenKqmReplay>>
) {
  if (!workersUsable() || kqmPoolSize() < 2) return undefined
  const runId = nextId++
  const snapshot = databaseSnapshot(database, {
    teamId: setup.teamId,
    artifacts: 'team',
    omitTeamAttacks: true,
  })
  const members = setup.names.map(({ characterKey }) => characterKey)
  let closed = false
  return {
    replay(input: KqmReplayInput) {
      if (closed) return Promise.reject(new TeamOptCancelled())
      if (input.calculate || input.onPlay) return fallback(input)
      const play = (input: PlayInput) =>
        new Promise<KqmPlayed | undefined>((resolve, reject) => {
          queue.push({
            kind: 'play',
            id: nextId++,
            runId,
            snapshot,
            setup,
            input,
            fallback: () => fallback(input),
            isCancelled: () => closed,
            resolve,
            reject,
          })
          schedule(kqmPoolSize())
        })
      // (side by side: a run often waits for one play alone)
      const parts = kqmPlayParts(input, members)
      if (!parts.length) return play(input)
      return Promise.all(parts.map((part) => play({ ...input, part }))).then(
        (played) => {
          const known = played.filter((p) => p !== undefined)
          return known.length === played.length
            ? joinedKqmPlay(known)
            : undefined
        }
      )
    },
    close() {
      if (closed) return
      closed = true
      cancelRun('play', runId)
    },
  }
}

function cancelRun(kind: 'play' | 'invest', runId: number) {
  for (const job of queue.slice()) {
    if (job.kind !== kind || job.runId !== runId) continue
    queue.splice(queue.indexOf(job), 1)
    job.reject(new TeamOptCancelled())
  }
  for (const slot of slots.slice()) {
    const [job] = slot.jobs
    if (job?.kind !== kind || job.runId !== runId) continue
    slot.worker.terminate()
    slots.splice(slots.indexOf(slot), 1)
    job.reject(new TeamOptCancelled())
  }
  if (queue.length) schedule(kind === 'play' ? kqmPoolSize() : investPoolSize())
}

function startBuilders(target: number) {
  while (slots.length < target) {
    const slot: Slot = {
      worker: steadyWorker(
        () =>
          // @ts-expect-error TS1470 (as above: loaded as a module)
          new Worker(new URL('./kqmBuild.worker.ts', import.meta.url), {
            type: 'module',
          })
      ),
      ready: false,
      setups: new Recent(SETUPS_SENT),
      plays: new Recent(PLAYS_SENT),
      jobs: [],
    }
    slots.push(slot)
    slot.worker.onmessage = ({ data }: MessageEvent<KqmBuildReply>) =>
      onReply(slot, data)
    slot.worker.onerror = (e) => {
      e.preventDefault?.()
      if (slots.includes(slot)) buildersBroke(e)
    }
  }
}

/** A builder failed (did not load): the work runs here */
function buildersBroke(event?: ErrorEvent) {
  if (failed) return
  failed = true
  // (its file did not come, as with a connection that was lost: later work asks for it again)
  if (event && !event.message)
    setTimeout(() => (failed = false), WORKER_AGAIN_MS)
  console.warn(
    'KQM builds without its workers:',
    errorFrom(workerFailure(event, 'A builder could not start'))
  )
  const running = slots.flatMap((s) => s.jobs)
  dropBuilders()
  queue.unshift(...running)
  void runInline()
}

/** Whether a builder has a problem's rotation, and so may have worked on it before */
const hasPlay = ({ key, plays }: Slot, job: PoolJob) =>
  job.kind === 'build' &&
  key === job.snapshot.key &&
  plays.has(numberOf(job.settings.attacks))

/**
 * The job to do next: a play (it takes the longest, and problems wait for it), then a problem of a
 * rotation that `slot` has, then the first one asked for
 */
function nextJob(slot?: Slot, allowInvest = true): PoolJob | undefined {
  let next: PoolJob | undefined
  let known: PoolJob | undefined
  for (const job of queue.slice()) {
    if (job.isCancelled()) {
      queue.splice(queue.indexOf(job), 1)
      job.reject(new KqmSearchCancelled())
      continue
    }
    if (!allowInvest && job.kind === 'invest') continue
    if (job.kind === 'play') {
      known = job
      break
    }
    next ??= job
    if (slot && !known && hasPlay(slot, job)) known = job
  }
  next = known ?? next
  if (next) queue.splice(queue.indexOf(next), 1)
  return next
}

/**
 * The job to wait behind a builder's own, so that it goes on while the page is busy: a problem of
 * a rotation it has, like the one before (the first of a rotation takes long), while there is one
 * more for every builder
 */
function nextBehind(slot: Slot): PoolJob | undefined {
  const [job] = slot.jobs
  if (queue.length < slots.length || !job || slot.first) return undefined
  if (job.kind !== 'build' || queue.some(({ kind }) => kind === 'play'))
    return undefined
  const index = queue.findIndex((x) => hasPlay(slot, x) && !x.isCancelled())
  return index < 0 ? undefined : queue.splice(index, 1)[0]
}

/** Something as it is sent: only its number once the builder has it */
function sent<T extends object>(has: Recent<true>, value: T): Sent<T> {
  const id = numberOf(value)
  const known = has.has(id)
  has.use(id, true)
  return known ? { id } : { id, value }
}

function send(slot: Slot, job: PoolJob) {
  slot.jobs.push(job)
  slot.first = !hasPlay(slot, job)
  if (slot.key !== job.snapshot.key) {
    const { key, dbIndex, entries } = job.snapshot
    slot.worker.postMessage({
      type: 'data',
      key,
      dbIndex,
      entries,
    } satisfies KqmBuildCommand)
    slot.key = key
    slot.setups = new Recent(SETUPS_SENT)
    slot.plays = new Recent(PLAYS_SENT)
    slot.investmentId = undefined
    slot.replayId = undefined
  }
  if (job.kind === 'play') {
    slot.worker.postMessage({
      type: 'play',
      id: job.id,
      key: job.snapshot.key,
      runId: job.runId,
      setup: slot.replayId === job.runId ? undefined : job.setup,
      input: job.input,
    } satisfies KqmBuildCommand)
    slot.replayId = job.runId
  } else if (job.kind === 'build') {
    const { attacks, ...settings } = job.settings
    slot.worker.postMessage({
      type: 'build',
      id: job.id,
      key: job.snapshot.key,
      setup: sent(slot.setups, job.setup),
      attacks: sent(slot.plays, attacks),
      settings,
    } satisfies KqmBuildCommand)
  } else {
    slot.worker.postMessage({
      type: 'invest',
      id: job.id,
      key: job.snapshot.key,
      runId: job.runId,
      base: slot.investmentId === job.runId ? undefined : job.base,
      changes: job.changes,
    } satisfies KqmBuildCommand)
    slot.investmentId = job.runId
  }
}

/** Another tab or window in front: nothing is drawn, and a task queued to draw waits long */
const pageHidden = () => globalThis.document?.visibilityState === 'hidden'

async function inlineReplay(job: ReplayJob) {
  if (!pageHidden()) await yieldTask()
  if (job.isCancelled()) throw new TeamOptCancelled()
  return job.fallback()
}

function runJobInline(job: PoolJob) {
  if (job.kind === 'play')
    return inlineReplay(job).then(job.resolve, job.reject)
  if (job.kind === 'build') {
    return inlineBuild(
      job.inline,
      job.setup,
      job.settings,
      job.isCancelled
    ).then(job.resolve, job.reject)
  }
  return inlineInvest(job.evaluate, job.changes, job.isCancelled).then(
    job.resolve,
    job.reject
  )
}

function dispatch() {
  const investCap = investPoolSize()
  let activeInvest = slots.filter((s) => s.jobs[0]?.kind === 'invest').length
  const trySend = (slot: Slot, job: PoolJob) => {
    try {
      send(slot, job)
      if (job.kind === 'invest') activeInvest++
    } catch {
      // A failed clone must not strand later jobs on an idle worker.
      slot.jobs.pop()
      void runJobInline(job)
    }
  }
  for (const slot of slots)
    while (slot.ready && !slot.jobs.length) {
      const job = nextJob(slot, activeInvest < investCap)
      if (!job) break
      trySend(slot, job)
    }
  for (const slot of slots) {
    const job = slot.jobs.length === 1 ? nextBehind(slot) : undefined
    if (job) trySend(slot, job)
  }
  if (!kqmBuildersBusy()) {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(dropIdleBuilders, IDLE_MS)
  }
}

function onReply(slot: Slot, reply: KqmBuildReply) {
  if (reply.type === 'ready') {
    slot.ready = true
    if (queue.length) dispatch()
    return
  }
  const index = slot.jobs.findIndex(({ id }) => id === reply.id)
  if (index < 0 || !slots.includes(slot)) return
  const [job] = slot.jobs.splice(index, 1)
  switch (reply.type) {
    case 'played':
      if (job.kind === 'play') job.resolve(reply.played)
      break
    case 'built':
      if (job.kind === 'build') job.resolve(reply.built)
      break
    case 'invested':
      if (job.kind === 'invest') job.resolve(reply.result)
      break
    case 'missing':
      // (it lost its copy: retry once, otherwise fall back inline to avoid an infinite IPC loop)
      slot.key = undefined
      if (!job.retried) {
        job.retried = true
        queue.unshift(job)
      } else {
        void runJobInline(job)
      }
      break
    case 'error':
      if (job.kind === 'play') {
        slot.replayId = undefined
        job.reject(errorFrom(reply))
        break
      }
      // (as run here: the same error, or the result when only the worker failed; a cancelled job
      // is not run)
      void runJobInline(job)
      break
  }
  dispatch()
}

async function inlineBuild(
  build: KqmBuilder,
  setup: TeamSetup,
  settings: KqmBuildSettings,
  isCancelled: () => boolean
) {
  if (!pageHidden()) await yieldTask()
  if (isCancelled()) throw new KqmSearchCancelled()
  return build(setup, settings)
}

async function inlineInvest(
  evaluate: ReturnType<typeof investmentEvaluator>,
  changes: InvestChanges,
  isCancelled: () => boolean
) {
  if (!pageHidden()) await yieldTask()
  if (isCancelled()) throw new KqmSearchCancelled()
  return evaluate(changes)
}

/** The queue run here, one at a time (the workers failed) */
async function runInline() {
  if (inlineRunning) return
  inlineRunning = true
  try {
    for (let job = nextJob(); job; job = nextJob()) {
      await runJobInline(job)
    }
  } finally {
    inlineRunning = false
  }
}

export const kqmBuildWorkers: KqmBuilders = {
  prepare: prepareKqmBuilders,
  builder: kqmProblemBuilder,
  release: releaseKqmBuilders,
}
