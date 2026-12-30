import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  deviceMemoryGb,
  errorFrom,
  steadyWorker,
  WORKER_AGAIN_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import { yieldTask } from '../GOSolver/yieldTask.js'
import type { KqmMains, KqmMainValues, KqmSets } from './pieces.js'
import type { KqmProblem, KqmProblemSpec } from './problem.js'
import type { KqmSetSearch } from './search.js'
import { searchSet } from './search.js'
import { kqmStandardId, kqmStandardOf } from './standards.js'

/*
 * The KQM searches' workers: a set's main stat and roll search (`searchSet`) runs in a pool of
 * workers, so a member's sets and weapons are searched in parallel and the page stays smooth.
 * Without workers (tests, or a worker that fails to load) the same searches run here, in turns.
 */

export type KqmWorkerCommand =
  | { type: 'init'; mainValues: KqmMainValues }
  | {
      type: 'set'
      id: number
      /** Its source only the first time the worker gets it */
      problem: Partial<KqmProblemSpec> & { id: string }
      sets: KqmSets
      mains?: KqmMains[]
      mainsSearched?: number
      exact?: boolean
    }
export type KqmWorkerReply =
  /** It has loaded */
  | { type: 'ready' }
  | {
      type: 'done'
      id: number
      result?: KqmSetSearch
      /** How long it took (ms) */
      took: number
    }
  | { type: 'missing'; id: number }
  | ({ type: 'error'; id: number } & PostedError)

export interface KqmSetTask {
  problem: KqmProblemSpec
  /** The same problem, compiled here (for running without workers) */
  local: KqmProblem
  sets: KqmSets
  mains: KqmMains[]
  mainsSearched?: number
  exact?: boolean
}

/** A run's searches were cancelled */
export class KqmSearchCancelled extends Error {}

interface Job {
  id: number
  task: KqmSetTask
  mainValues: KqmMainValues
  isCancelled: () => boolean
  resolve: (r: KqmSetSearch | undefined) => void
  reject: (e: unknown) => void
}
interface Slot {
  worker: SteadyWorker
  /** Until then its jobs go to the workers that have loaded */
  ready: boolean
  /** The main stats' values it was sent */
  values?: KqmMainValues
  /** The problems the worker has, oldest first (as the worker keeps them) */
  problems: Map<string, KqmMains[]>
  /** The jobs it was sent, in their order */
  jobs: Job[]
}

/** Problems a worker keeps compiled (as in `worker.ts`) */
const PROBLEMS_KEPT = 8
/** Searches a worker has at once: the next one waits there, not for the page to have time */
const JOBS_SENT = 2
/** Behind a longer search nothing waits: another worker may be free before it (ms) */
const LONG_SEARCH_MS = 20
/** Two more workers start when the searches waiting would take the usual ones longer (ms) */
const LONG_WAIT_MS = 200
/** Unused workers are dropped after this long */
const POOL_IDLE_MS = 60_000
/** Without workers: a turn's length before the page gets a frame */
const INLINE_SLICE_MS = 24

let slots: Slot[] = []
let workersFailed = false
const queue: Job[] = []
let nextId = 1
/** How long a search that proves its rolls takes, about (the last ones count most, ms) */
let exactMs = LONG_SEARCH_MS
let idleTimer: ReturnType<typeof setTimeout> | undefined
let inlineRunning = false

// Dev only: workers run the code they were started with, so drop them on hot replacement
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  () => dropWorkers()
)

/** How many searches run at once */
export function kqmParallelism() {
  return workersUsable() ? poolSize() : 1
}
/**
 * The workers a run has. It waits for its formulas as much as for most searches, so more than 3 add
 * little; `long`: while it waits for searches that prove their rolls and take long. Each is a whole
 * JavaScript engine, about 60 MB in a run.
 */
function poolSize(long?: boolean) {
  const cores = globalThis.navigator?.hardwareConcurrency || 4
  const memory = deviceMemoryGb() ?? 0
  return Math.max(1, Math.min(cores - 1, long && memory >= 8 ? 5 : 3))
}
function workersUsable() {
  return !workersFailed && typeof Worker !== 'undefined'
}

function dropWorkers() {
  for (const slot of slots) slot.worker.terminate()
  slots = []
}

/**
 * Ends the workers once a run is over (what they compiled is large, and in the page's process):
 * the next run starts new ones. Searches still queued are left to finish first. `afterMs`: they
 * are kept that long unused first (a comparison: the next pick needs them again).
 */
export function releaseKqmWorkers(afterMs = 0) {
  clearTimeout(idleTimer)
  if (kqmWorkersBusy())
    idleTimer = setTimeout(() => releaseKqmWorkers(afterMs), 1000)
  else if (afterMs > 0) idleTimer = setTimeout(dropWorkers, afterMs)
  else dropWorkers()
}

/** Searches are queued or running */
export function kqmWorkersBusy() {
  return queue.length > 0 || slots.some((s) => s.jobs.length)
}

/**
 * Starts a run's workers ahead of its first search: each loads its code first, and a run that
 * starts one when it needs it waits for that. (A full run proves its rolls once it has settled:
 * it starts the workers it has more for that then.)
 */
export function prepareKqmWorkers() {
  clearTimeout(idleTimer)
  if (!workersUsable()) return
  try {
    startWorkers(poolSize())
  } catch {
    workersBroke()
  }
}

/** Workers for the searches waiting */
function startNeededWorkers() {
  const busy = slots.filter((s) => s.jobs.length).length
  const waiting = queue.filter(({ task }) => task.exact).length * exactMs
  const long = waiting > LONG_WAIT_MS * poolSize()
  startWorkers(Math.min(poolSize(long), queue.length + busy))
}

function startWorkers(count: number) {
  while (slots.length < count) {
    const slot: Slot = {
      worker: steadyWorker(
        () =>
          new Worker(new URL('./worker.ts', import.meta.url), {
            type: 'module',
          })
      ),
      ready: false,
      problems: new Map(),
      jobs: [],
    }
    slots.push(slot)
    slot.worker.onmessage = ({ data }: MessageEvent<KqmWorkerReply>) =>
      onReply(slot, data)
    slot.worker.onerror = (e) => {
      e.preventDefault?.()
      workersBroke(e)
    }
  }
}

/** A worker failed (did not load): the searches go on here */
function workersBroke(event?: ErrorEvent) {
  if (workersFailed) return
  workersFailed = true
  // (its file did not come, as with a connection that was lost: later searches ask for it again)
  if (event && !event.message)
    setTimeout(() => (workersFailed = false), WORKER_AGAIN_MS)
  console.warn(
    'KQM searches without its workers:',
    errorFrom(workerFailure(event, 'A search worker could not start'))
  )
  const running = slots.flatMap((s) => s.jobs)
  dropWorkers()
  queue.unshift(...running)
  runInline()
}

/**
 * Searches each set's best main stats and rolls (`searchSet`), in parallel where workers are
 * available: one promise per task, in the tasks' order
 */
export function queueKqmSetTasks(
  tasks: KqmSetTask[],
  mainValues: KqmMainValues,
  isCancelled: () => boolean
): Promise<KqmSetSearch | undefined>[] {
  clearTimeout(idleTimer)
  const promises = tasks.map(
    (task) =>
      new Promise<KqmSetSearch | undefined>((resolve, reject) =>
        queue.push({
          id: nextId++,
          task,
          mainValues,
          isCancelled,
          resolve,
          reject,
        })
      )
  )
  if (workersUsable()) {
    try {
      startNeededWorkers()
    } catch {
      workersBroke()
    }
  }
  if (workersUsable()) dispatch()
  else runInline()
  return promises
}

/**
 * A problem's key in the workers: its id, and its artifact standard when not KQMS (a worker keeps
 * problems by key, so a run with another artifact standard never reuses one)
 */
const keyOf = (problem: KqmProblemSpec) => {
  const standard = kqmStandardOf(problem.standard)
  return standard === 'kqms'
    ? problem.id
    : `${problem.id}|${kqmStandardId(standard)}`
}

/**
 * Takes the next job for a worker: one whose problem it already has, else one that no worker has
 * (each prepares a problem before its first search, which takes longer than most searches), else
 * the first
 */
function nextJob(slot: Slot): Job | undefined {
  while (queue.length) {
    let index = -1
    let unknown = -1
    for (let i = 0; i < queue.length && i < 32 && index < 0; i++) {
      const key = keyOf(queue[i].task.problem)
      if (slot.problems.has(key)) index = i
      else if (unknown < 0 && !slots.some((s) => s.problems.has(key)))
        unknown = i
    }
    if (index < 0) index = Math.max(unknown, 0)
    // (it waits for a free worker instead)
    if (
      slot.jobs.length &&
      exactMs >= LONG_SEARCH_MS &&
      (slot.jobs[0].task.exact || queue[index].task.exact)
    )
      return undefined
    const [job] = queue.splice(index, 1)
    if (!job.isCancelled()) return job
    job.reject(new KqmSearchCancelled())
  }
  return undefined
}

function send(slot: Slot, job: Job) {
  slot.jobs.push(job)
  if (slot.values !== job.mainValues) {
    slot.worker.postMessage({
      type: 'init',
      mainValues: job.mainValues,
    } satisfies KqmWorkerCommand)
    slot.values = job.mainValues
  }
  const { problem } = job.task
  const key = keyOf(problem)
  const previous = slot.problems.get(key)
  // Each problem's sets share one immutable list of main stats.
  const sendMains = previous !== job.task.mains
  if (sendMains) {
    slot.problems.set(key, job.task.mains)
    if (slot.problems.size > PROBLEMS_KEPT)
      slot.problems.delete(slot.problems.keys().next().value!)
  }
  slot.worker.postMessage({
    type: 'set',
    id: job.id,
    problem: previous ? { id: key } : { ...problem, id: key },
    sets: job.task.sets,
    ...(sendMains && { mains: job.task.mains }),
    ...(job.task.mainsSearched !== undefined && {
      mainsSearched: job.task.mainsSearched,
    }),
    ...(job.task.exact && { exact: true }),
  } satisfies KqmWorkerCommand)
}

function dispatch() {
  for (let sent = 0; sent < JOBS_SENT; sent++)
    for (const slot of slots) {
      if (!slot.ready || slot.jobs.length !== sent) continue
      const job = nextJob(slot)
      if (job) send(slot, job)
    }
  if (!queue.length && slots.every((s) => !s.jobs.length)) {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(dropWorkers, POOL_IDLE_MS)
  }
}

function onReply(slot: Slot, reply: KqmWorkerReply) {
  if (reply.type === 'ready') {
    slot.ready = true
    if (queue.length) dispatch()
    return
  }
  const job = slot.jobs.find(({ id }) => id === reply.id)
  if (!job) return
  slot.jobs.splice(slot.jobs.indexOf(job), 1)
  switch (reply.type) {
    case 'done':
      if (job.task.exact) exactMs += (reply.took - exactMs) / 16
      job.resolve(reply.result)
      break
    case 'missing':
      // (it dropped the problem: send it again, with its source)
      slot.problems.delete(keyOf(job.task.problem))
      queue.unshift(job)
      break
    case 'error':
      job.reject(errorFrom(reply))
      break
  }
  dispatch()
}

/** Without workers: the searches one after another, with a frame for the page now and then */
function runInline() {
  if (inlineRunning) return
  inlineRunning = true
  const step = () => {
    const start = performance.now()
    while (queue.length && performance.now() - start < INLINE_SLICE_MS) {
      const job = queue.shift()!
      if (job.isCancelled()) {
        job.reject(new KqmSearchCancelled())
        continue
      }
      try {
        const { local, sets, mains, mainsSearched, exact } = job.task
        job.resolve(
          searchSet(local, sets, mains, job.mainValues, mainsSearched, exact)
        )
      } catch (e) {
        job.reject(e)
      }
    }
    if (queue.length) void yieldTask().then(step)
    else inlineRunning = false
  }
  void yieldTask().then(step)
}
