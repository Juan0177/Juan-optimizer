import { SandboxStorage } from '@genshin-optimizer/common/database'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import type {
  KqmPlayed,
  KqmReplayInput,
  Snapshot,
  SnapshotScope,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  KqmSearchCancelled,
  kqmWorkersBusy,
  yieldTask,
} from '@genshin-optimizer/gi/solver'
import {
  type InvestChanges,
  type InvestJob,
  type InvestResult,
  investmentEvaluator,
} from './investment'
import type { KqmBuildSettings, KqmBuiltProblem } from './kqmBuild'
import { buildKqmProblem } from './kqmBuild'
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
      dbIndex: 1 | 2 | 3 | 4
      entries: Record<string, string>
    }
  | {
      type: 'build'
      id: number
      key: string
      teamId: string
      gender: GenderKey
      settings: KqmBuildSettings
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
  | { type: 'played'; id: number; played?: KqmPlayed }
  | { type: 'built'; id: number; built?: KqmBuiltProblem }
  | { type: 'invested'; id: number; result?: InvestResult }
  | { type: 'missing'; id: number }
  | { type: 'error'; id: number; message: string }

interface BuildJob {
  kind: 'build'
  id: number
  database: ArtCharDatabase
  snapshot: Snapshot
  teamId: string
  gender: GenderKey
  settings: KqmBuildSettings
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
  worker: Worker
  /** The database copy it has */
  key?: string
  replayId?: number
  investmentId?: number
  job?: PoolJob
}

let slots: Slot[] = []
let failed = false
const queue: PoolJob[] = []
let nextId = 1
let idleTimer: ReturnType<typeof setTimeout> | undefined
let inlineRunning = false
/** Unused builders are dropped after this long */
const IDLE_MS = 30_000

const cores = () => globalThis.navigator?.hardwareConcurrency || 4
const deviceMemoryGb = () =>
  (globalThis.navigator as { deviceMemory?: number } | undefined)
    ?.deviceMemory ?? 8
/**
 * The most builders one can choose: Chrome shares one 4 GB V8 pointer-compression cage across
 * the page and every dedicated worker (search workers and the replay worker run beside builders),
 * so cap builders at 4 on 8 GB+ devices (2 on 4 GB, 1 below) to prevent renderer OOM crashes.
 */
export const kqmBuildThreadsMax = () => {
  const memory = deviceMemoryGb()
  const cap = memory >= 8 ? 4 : memory >= 4 ? 2 : 1
  return Math.max(1, Math.min(cores() - 1, cap))
}
// Leave room for set searches and, on Quick runs, a separate replay worker.
export function kqmBuildThreadsAuto() {
  return Math.max(1, Math.min(cores() - 2, kqmBuildThreadsMax(), 2))
}
const THREADS_KEY = 'kqm_build_threads'
/** The builders chosen on this device (undefined: `kqmBuildThreadsAuto`) */
export function kqmBuildThreads(): number | undefined {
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
  if (!queue.length && slots.every((s) => !s.job)) dropBuilders()
}
// Dev only: workers run the code they were started with, so drop them on hot replacement
// (this library is typed as CommonJS; the app's bundler and the tests load it as a module)
// @ts-expect-error TS1470
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  () => dropBuilders()
)

function poolSize() {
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
    if (slots[i].job) continue
    slots[i].worker.terminate()
    slots.splice(i, 1)
  }
}

/** Problems are queued or being built */
export function kqmBuildersBusy() {
  return queue.length > 0 || slots.some((s) => s.job)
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
 * A run's problem builder: `build` gives a problem as `buildKqmProblem` would here, built in a
 * worker. The database is copied when the first problem is asked for.
 */
export function kqmProblemBuilder(
  database: ArtCharDatabase,
  isCancelled: () => boolean
) {
  let copy: Snapshot | undefined
  let copyTeamId: string | undefined
  return {
    build(
      teamId: string,
      gender: GenderKey,
      settings: KqmBuildSettings
    ): Promise<KqmBuiltProblem | undefined> {
      clearTimeout(idleTimer)
      if (!workersUsable())
        return inlineBuild(database, teamId, gender, settings, isCancelled)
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
          database,
          snapshot,
          teamId,
          gender,
          settings,
          isCancelled,
          resolve,
          reject,
        })
        schedule(poolSize())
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
  Math.min(limit, slots.filter((s) => s.job).length + queue.length)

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

// A Full run can play a reset candidate on one builder while the other builds ordinary weapons.
export function pooledKqmReplay(
  database: ArtCharDatabase,
  setup: KqmReplaySetup,
  fallback: NonNullable<ReturnType<typeof writtenKqmReplay>>
) {
  if (!workersUsable() || poolSize() < 2) return undefined
  const runId = nextId++
  const snapshot = databaseSnapshot(database, {
    teamId: setup.teamId,
    artifacts: 'team',
    omitTeamAttacks: true,
  })
  let closed = false
  return {
    replay(input: KqmReplayInput) {
      if (closed) return Promise.reject(new TeamOptCancelled())
      if (input.calculate || input.onPlay) return fallback(input)
      return new Promise<KqmPlayed | undefined>((resolve, reject) => {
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
        schedule(poolSize())
      })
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
    const job = slot.job
    if (job?.kind !== kind || job.runId !== runId) continue
    slot.worker.terminate()
    slots.splice(slots.indexOf(slot), 1)
    job.reject(new TeamOptCancelled())
  }
  if (queue.length) schedule(kind === 'play' ? poolSize() : investPoolSize())
}

function startBuilders(target: number) {
  while (slots.length < target) {
    const slot: Slot = {
      // @ts-expect-error TS1470 (as above: loaded as a module)
      worker: new Worker(new URL('./kqmBuild.worker.ts', import.meta.url), {
        type: 'module',
      }),
    }
    slot.worker.onmessage = ({ data }: MessageEvent<KqmBuildReply>) =>
      onReply(slot, data)
    slot.worker.onerror = (e) => {
      e.preventDefault?.()
      if (slots.includes(slot)) buildersBroke()
    }
    slots.push(slot)
  }
}

/** A builder failed (did not load): the work runs here */
function buildersBroke() {
  if (failed) return
  failed = true
  const running = slots.flatMap((s) => (s.job ? [s.job] : []))
  dropBuilders()
  queue.unshift(...running)
  void runInline()
}

function nextJob(allowInvest = true): PoolJob | undefined {
  for (let i = 0; i < queue.length; ) {
    const job = queue[i]
    if (job.isCancelled()) {
      queue.splice(i, 1)
      job.reject(new KqmSearchCancelled())
      continue
    }
    if (!allowInvest && job.kind === 'invest') {
      i++
      continue
    }
    queue.splice(i, 1)
    return job
  }
  return undefined
}

function send(slot: Slot, job: PoolJob) {
  slot.job = job
  if (slot.key !== job.snapshot.key) {
    const { key, dbIndex, entries } = job.snapshot
    slot.worker.postMessage({
      type: 'data',
      key,
      dbIndex,
      entries,
    } satisfies KqmBuildCommand)
    slot.key = key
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
    slot.worker.postMessage({
      type: 'build',
      id: job.id,
      key: job.snapshot.key,
      teamId: job.teamId,
      gender: job.gender,
      settings: job.settings,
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
      job.database,
      job.teamId,
      job.gender,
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
  let activeInvest = slots.filter((s) => s.job?.kind === 'invest').length
  for (const slot of slots) {
    while (!slot.job) {
      const job = nextJob(activeInvest < investCap)
      if (!job) break
      try {
        send(slot, job)
        if (job.kind === 'invest') activeInvest++
      } catch {
        // A failed clone must not strand later jobs on an idle worker.
        slot.job = undefined
        void runJobInline(job)
      }
    }
  }
  if (!queue.length && slots.every((s) => !s.job)) {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(dropIdleBuilders, IDLE_MS)
  }
}

function onReply(slot: Slot, reply: KqmBuildReply) {
  const job = slot.job
  if (!job || job.id !== reply.id || !slots.includes(slot)) return
  slot.job = undefined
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
        job.reject(new Error(reply.message))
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
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: KqmBuildSettings,
  isCancelled: () => boolean
) {
  if (!pageHidden()) await yieldTask()
  if (isCancelled()) throw new KqmSearchCancelled()
  return buildKqmProblem(database, teamId, gender, settings)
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
  builder: kqmProblemBuilder,
  release: releaseKqmBuilders,
}
