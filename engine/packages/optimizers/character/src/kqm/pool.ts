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
  | { type: 'done'; id: number; result?: KqmSetSearch }
  | { type: 'missing'; id: number }
  | { type: 'error'; id: number; message: string }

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
  worker: Worker
  /** The problems the worker has, oldest first (as the worker keeps them) */
  problems: Map<string, KqmMains[]>
  job?: Job
}

/** Problems a worker keeps compiled (as in `worker.ts`) */
const PROBLEMS_KEPT = 8
/** Unused workers are dropped after this long */
const POOL_IDLE_MS = 60_000
/** Without workers: a turn's length before the page gets a frame */
const INLINE_SLICE_MS = 24

let slots: Slot[] = []
let sentValues: KqmMainValues | undefined
let workersFailed = false
const queue: Job[] = []
let nextId = 1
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
function poolSize() {
  const cores = globalThis.navigator?.hardwareConcurrency || 4
  // (the page's own thread builds the problems meanwhile, and is what a run waits on: more
  // workers add little speed, but each is a whole JavaScript engine, ~150–250 MB at a run's peak)
  return Math.max(1, Math.min(cores - 1, 3))
}
function workersUsable() {
  return !workersFailed && typeof Worker !== 'undefined'
}

function dropWorkers() {
  for (const slot of slots) slot.worker.terminate()
  slots = []
  sentValues = undefined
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
  return queue.length > 0 || slots.some((s) => s.job)
}

function startWorkers(mainValues: KqmMainValues) {
  // Full searches also keep a pool of formula builders in the renderer.
  const available = queue[0]?.task.exact ? Math.min(2, poolSize()) : poolSize()
  for (let i = slots.length - 1; i >= available; i--) {
    if (slots[i].job) continue
    slots[i].worker.terminate()
    slots.splice(i, 1)
  }
  if (slots.length === available && sentValues === mainValues) return
  const needed = Math.min(
    available,
    queue.length + slots.filter((s) => s.job).length
  )
  const first = sentValues === mainValues ? slots.length : 0
  while (slots.length < needed) {
    const slot: Slot = {
      worker: new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      }),
      problems: new Map(),
    }
    slot.worker.onmessage = ({ data }: MessageEvent<KqmWorkerReply>) =>
      onReply(slot, data)
    slot.worker.onerror = (e) => {
      e.preventDefault?.()
      workersBroke()
    }
    slots.push(slot)
  }
  for (let i = first; i < slots.length; i++)
    slots[i].worker.postMessage({
      type: 'init',
      mainValues,
    } satisfies KqmWorkerCommand)
  sentValues = mainValues
}

/** A worker failed (did not load): the searches go on here */
function workersBroke() {
  if (workersFailed) return
  workersFailed = true
  const running = slots.flatMap((s) => (s.job ? [s.job] : []))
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
      startWorkers(mainValues)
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

/** Takes the next job for a worker: one whose problem it already has, else the first */
function nextJob(slot: Slot): Job | undefined {
  while (queue.length) {
    const scan = Math.min(queue.length, 32)
    let index = 0
    for (let i = 0; i < scan; i++)
      if (slot.problems.has(keyOf(queue[i].task.problem))) {
        index = i
        break
      }
    const [job] = queue.splice(index, 1)
    if (!job.isCancelled()) return job
    job.reject(new KqmSearchCancelled())
  }
  return undefined
}

function dispatch() {
  for (const slot of slots) {
    if (slot.job) continue
    const job = nextJob(slot)
    if (!job) break
    slot.job = job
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
  if (!queue.length && slots.every((s) => !s.job)) {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(dropWorkers, POOL_IDLE_MS)
  }
}

function onReply(slot: Slot, reply: KqmWorkerReply) {
  const job = slot.job
  slot.job = undefined
  if (!job || job.id !== reply.id) {
    dispatch()
    return
  }
  switch (reply.type) {
    case 'done':
      job.resolve(reply.result)
      break
    case 'missing':
      // (it dropped the problem: send it again, with its source)
      slot.problems.delete(keyOf(job.task.problem))
      queue.unshift(job)
      break
    case 'error':
      job.reject(new Error(reply.message))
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
