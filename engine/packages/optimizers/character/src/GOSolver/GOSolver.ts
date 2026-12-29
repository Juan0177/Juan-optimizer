import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  errorFrom,
  steadyWorker,
  workerFailure,
} from '@genshin-optimizer/common/util'
import type { ArtifactsBySlot, SolverBuild } from '../common.js'
import { countBuilds, mergeBuilds, mergePlot } from '../common.js'
import type {
  FinalizeResult,
  OptProblemInput,
  PlotConfig,
  Setup,
  WorkerCommand,
  WorkerResult,
  WorkItem,
} from '../type.js'
import { exclusionMasks } from './exclusion.js'
import { GPUSolver } from './gpu.js'
import { getSharedDevice } from './gpuDevice.js'
import type { GPUCandidate } from './gpuSubsets.js'
import { PlotStore } from './plotStore.js'
import {
  chunkSizeFor,
  insertTop,
  ThresholdTracker,
  takeBatch,
  WorkHeap,
} from './schedule.js'
import { yieldTask } from './yieldTask.js'

const workerError = ({ message, stack }: PostedError) =>
  errorFrom({ message: `Worker Error: ${message}`, stack })

/** Problems up to this many builds are solved by the lead worker alone, right away */
const LOCAL_MAX = 1_000_000
/**
 * WebGPU is used (racing the CPU workers, see `start`) for problems with at least this many
 * builds in their whole search space
 */
const GPU_MIN_TOTAL = 64_000_000
/**
 * The CPU workers wait while the GPU sweeps (running both made the tab stutter, for no gain with
 * a working GPU), unless the GPU looks this slow (ms, projected from its progress): then they race
 */
const GPU_HEDGE_MS = 60_000
/** Idle pooled workers are terminated after this long */
const POOL_IDLE_MS = 120_000
/** If the lead worker does not answer within this long, it is replaced (once) by a fresh worker */
const LEAD_TIMEOUT_MS = 20_000

type GpuCoverage = {
  /** Every build using only these IDs is known to miss the requested floor. */
  covered?: ReadonlySet<string>
  completed: (arts: ArtifactsBySlot, best: number | undefined) => void
}

type Status = Record<
  | 'tested'
  | 'failed'
  | 'skipped'
  | 'total'
  | 'testedPerSecond'
  | 'skippedPerSecond',
  number
> & {
  /**
   * Every combination of the slots' artifacts, set rules not yet applied: the GPU sweeps that many
   * until the lead knows `total` (the builds the set rules allow, the count other optimizers show).
   * Progress then reads against it as a share only, never as a count of builds to check.
   */
  upper?: number
}

// Workers are pooled across runs: no startup cost on re-runs, and their compiled kernels and
// JIT state stay warm (re-running the same character/settings skips the kernel warm-up).
const pool: SteadyWorker[] = []
let poolTimer: ReturnType<typeof setTimeout> | undefined
let nextRun = 0
// Dev only: pooled workers run the code they were started with, so drop them when this
// module is hot-replaced instead of mixing versions
;(import.meta as { hot?: { dispose: (cb: () => void) => void } }).hot?.dispose(
  () => pool.splice(0).forEach((w) => w.terminate())
)
function newWorker(): SteadyWorker {
  return steadyWorker(
    () =>
      new Worker(new URL('./BackgroundWorker.ts', import.meta.url), {
        type: 'module',
      })
  )
}
function acquireWorker(): SteadyWorker {
  clearTimeout(poolTimer)
  return pool.pop() ?? newWorker()
}
function releaseWorkers(workers: SteadyWorker[]) {
  const max = globalThis.navigator?.hardwareConcurrency || 8
  for (const w of workers) {
    w.onmessage = null
    w.onerror = null
    if (pool.length < max) pool.push(w)
    else w.terminate()
  }
  clearTimeout(poolTimer)
  poolTimer = setTimeout(
    () => pool.splice(0).forEach((w) => w.terminate()),
    POOL_IDLE_MS
  )
}

/**
 * Start loading a solver worker ahead of the first run (e.g. when the optimizer UI opens),
 * so that the run does not wait for the worker to load. It is dropped after `POOL_IDLE_MS`
 * if no run uses it.
 */
export function prewarmSolver() {
  if (!pool.length && typeof Worker !== 'undefined')
    releaseWorkers([newWorker()])
}

/**
 * Artifact optimizer: finds the `topN` builds maximizing the optimization target subject to
 * the constraints (and, when plotting, the best build per plot value).
 *
 * Nothing heavy runs on the calling (UI) thread: a lead worker preprocesses the problem and
 * either solves it right away (small problems) or enumerates the initial work. More workers
 * then join and pull from a best-first queue of sub-spaces; the global top-N threshold is
 * merged from every worker's best builds and broadcast so that all of them prune with it.
 * Large problems can also be brute-forced on the GPU (WebGPU), every GPU candidate being
 * re-evaluated exactly.
 */
export class GOSolver {
  private readonly problem: OptProblemInput
  private readonly status: Status
  private readonly numWorkers: number
  private readonly run = nextRun++
  private workers: SteadyWorker[] = []
  /** Workers with an outstanding command (may still be computing for this run) */
  private readonly busy = new Set<SteadyWorker>()
  private gpu: GPUSolver | undefined
  private finished = false
  private waitingLead?: SteadyWorker
  private leadTimer?: ReturnType<typeof setTimeout>
  private rejectSolve: ((e: unknown) => void) | undefined
  private stopTracking: (() => void) | undefined

  /** Whether this search may use the GPU (default: the user's setting, see `optimizerGpuEnabled`) */
  private readonly useGpu: boolean | undefined
  /** The GPU takes searches of at least this many builds (default `GPU_MIN_TOTAL`) */
  private readonly gpuMinTotal: number
  private readonly coverage?: GpuCoverage
  private readonly claimHelpers?: (requested: number) => number
  private readonly background: boolean
  constructor(
    problem: OptProblemInput,
    status: Status,
    numWorker: number,
    {
      gpu,
      gpuMinTotal,
      coverage,
      background = false,
      claimHelpers,
    }: {
      gpu?: boolean
      gpuMinTotal?: number
      coverage?: GpuCoverage
      background?: boolean
      claimHelpers?: (requested: number) => number
    } = {}
  ) {
    this.problem = problem
    this.status = status
    this.useGpu = gpu
    this.coverage = coverage
    this.gpuMinTotal = gpuMinTotal ?? GPU_MIN_TOTAL
    this.background = background
    this.claimHelpers = claimHelpers
    // one core is left for the browser (drawing the page, the GPU process): with every core busy
    // computing, the whole tab stutters while the optimizer runs
    const cores = globalThis.navigator?.hardwareConcurrency || 8
    this.numWorkers = Math.max(
      1,
      Math.min(Math.floor(numWorker) || 1, cores - 1)
    )
    status.total = Number.NaN
    status.testedPerSecond = 0
    status.skippedPerSecond = 0
  }

  /** Stop solving (rejecting `solve` with `e` if still running) and release the workers */
  cancel(e?: unknown) {
    if (!this.finished) {
      this.finished = true
      this.rejectSolve?.(e ?? new Error('Solver cancelled'))
    }
    clearTimeout(this.leadTimer)
    // An idle GPU lead can still retain the entire CPU fallback until its next run.
    this.waitingLead?.postMessage({
      command: 'discard',
      run: this.run,
    } satisfies WorkerCommand)
    this.waitingLead = undefined
    this.stopTracking?.()
    // Busy workers are still computing for this run: stop them. Idle ones go back to the pool.
    this.workers.filter((w) => this.busy.has(w)).forEach((w) => w.terminate())
    releaseWorkers(this.workers.filter((w) => !this.busy.has(w)))
    this.workers = []
    this.busy.clear()
    this.gpu?.destroy()
    this.gpu = undefined
  }

  async solve(): Promise<FinalizeResult[]> {
    this.stopTracking = this.trackBuildsPerSecond()
    try {
      return await new Promise<FinalizeResult[]>((resolve, reject) => {
        this.rejectSolve = reject
        this.start(resolve)
      })
    } finally {
      clearTimeout(this.leadTimer)
      this.stopTracking()
    }
  }

  private start(resolve: (r: FinalizeResult[]) => void) {
    const { status, run, problem } = this
    const plotMode = !!problem.plotBase
    const mins = problem.constraints
      .filter((c) => c.min > Number.NEGATIVE_INFINITY)
      .map((c) => c.min)
    const nCons = mins.length
    const topN = problem.topN
    // "Beat this value", a constraint on the target itself (each step of Team Optimize asks its
    // member to beat its current build): few builds meet the constraints, and the GPU collects
    // them as it sweeps instead of sweeping twice
    const floored = problem.constraints.some(
      (c) =>
        c.value === problem.optimizationTarget &&
        c.min > Number.NEGATIVE_INFINITY
    )

    let leadReady = false
    /** The GPU is sweeping: the CPU workers wait (see `GPU_HEDGE_MS`) */
    let gpuRacing = false,
      cpuHedge = false
    /** Starts the helper workers (deferred while the GPU sweeps) */
    let spawnHelpers: (() => void) | undefined
    // The GPU may solve the problem alone: the lead then prepares the CPU's work only once it
    // is needed (`proceed`), and meanwhile stays idle, so it is not stopped when the GPU wins
    // (and goes back to the pool, warm, for the next run)
    const waitForCPU =
      optimizerGpuSupported() &&
      (this.useGpu ?? optimizerGpuEnabled()) &&
      countBuilds(problem.arts) >= this.gpuMinTotal
    // Start adapter negotiation while the lead preprocesses the first large problem.
    if (waitForCPU) void getSharedDevice()
    let leadWorker: SteadyWorker | undefined
    const proceed = () => {
      const lead = this.waitingLead
      if (!lead) return
      this.waitingLead = undefined
      post(lead, { command: 'proceed', run })
    }
    /** Builds the lead dropped while preparing, counted once the CPU does the work */
    let leadSkipped = 0
    let plot: PlotConfig | undefined
    let chunkSize = Number.POSITIVE_INFINITY
    const cpuHeap = new WorkHeap()
    const route = (item: WorkItem) => cpuHeap.push(item)

    const tracker = new ThresholdTracker(topN)
    let threshold = Number.NEGATIVE_INFINITY
    const post = (w: SteadyWorker, msg: WorkerCommand, expectReply = true) => {
      if (expectReply) this.busy.add(w)
      w.postMessage(msg)
    }
    const report = (source: unknown, values: number[]) => {
      const t = tracker.report(source, values)
      if (t > threshold) {
        threshold = t
        for (const w of ready)
          post(w, { command: 'threshold', run, threshold: t }, false)
      }
    }
    const skip = (count: number) => (status.skipped += count)

    const ready: SteadyWorker[] = [] // initialized for this run
    const idle: SteadyWorker[] = []
    /** Helpers asked to join that are still starting (loading, initializing) */
    const starting = new Set<SteadyWorker>()
    let finalizing = false
    const finals: {
      builds: SolverBuild[]
      plotData?: FinalizeResult['plotData']
    }[] = []

    const fail = (e: unknown) => {
      if (!this.finished) this.cancel(e)
    }
    const finish = (
      builds: SolverBuild[],
      plotData: FinalizeResult['plotData']
    ) => {
      if (this.finished) return
      this.finished = true
      this.cancel() // releases the (now idle) workers to the pool
      resolve([{ resultType: 'finalize', builds, plotData }])
    }

    const pump = () => {
      if (this.finished || finalizing || !leadReady) return
      if (gpuRacing && !cpuHedge) return
      while (idle.length) {
        const batch = takeBatch(cpuHeap, threshold, plotMode, skip)
        if (!batch.length) break
        post(idle.pop()!, { command: 'work', run, items: batch, chunkSize })
      }
      if (this.busy.size === starting.size && !cpuHeap.size) {
        finalizing = true
        // Helpers that are still starting have nothing to report: do not wait for them
        starting.forEach(retire)
        for (const w of ready) post(w, { command: 'finalize', run })
      }
    }
    /** Lets a helper that was not needed after all finish starting, then pools it */
    const retire = (w: SteadyWorker) => {
      starting.delete(w)
      this.busy.delete(w)
      this.workers = this.workers.filter((x) => x !== w)
      w.onmessage = ({ data: r }: MessageEvent<WorkerResult>) => {
        if (r.run !== run) return
        // `finalize` drops the run's state, so that the pooled worker holds no memory
        if (r.resultType === 'ready')
          w.postMessage({ command: 'finalize', run })
        else if (r.resultType === 'finalized') releaseWorkers([w])
        else w.terminate()
      }
      w.onerror = () => w.terminate()
    }

    /** Let the CPU workers work: the GPU failed, or looks slow (`hedge`: it carries on, racing) */
    const startCPU = (hedge: boolean) => {
      if (this.finished || !gpuRacing || cpuHedge) return
      if (hedge) cpuHedge = true
      else gpuRacing = false
      // the status now shows the CPU's progress
      status.tested = 0
      status.failed = 0
      status.skipped += leadSkipped
      leadSkipped = 0
      proceed()
      spawnHelpers?.()
      pump()
    }
    /**
     * The GPU solves the problem on its own: one dense sweep of the whole search space, with the
     * set rules checked per build (see `gpu.ts`). The CPU workers wait meanwhile (the lead still
     * prepares their work): if the GPU fails they take over, and if it looks slow they race it
     * (first to finish wins; both are exact). It starts as soon as the lead has preprocessed the
     * problem.
     */
    const raceGPU = async (
      setup: Setup,
      plotCfg: PlotConfig | undefined,
      fullTotal: number
    ) => {
      gpuRacing = true
      // the progress bar follows the GPU (as a share of every combination, until the lead knows
      // the exact total)
      status.upper = fullTotal
      const started = performance.now()
      try {
        const gpu = await GPUSolver.create(
          setup,
          plotCfg,
          exclusionMasks(problem.exclusion)
        )
        if (!gpu) return startCPU(false)
        if (this.finished) return gpu.destroy()
        this.gpu = gpu
        const sweep = (exhaustive: boolean) =>
          gpu.run(
            setup.arts,
            plotMode ? Number.NEGATIVE_INFINITY : threshold,
            (fraction) => {
              if (this.finished || cpuHedge) return
              status.tested = Math.round(
                Math.min(1, fraction) *
                  (Number.isFinite(status.total) ? status.total : fullTotal)
              )
              const elapsed = performance.now() - started
              if (
                !this.background &&
                elapsed > 3000 &&
                elapsed / fraction > GPU_HEDGE_MS
              )
                startCPU(true)
            },
            floored,
            this.background,
            exhaustive ? { exhaustive } : { covered: this.coverage?.covered }
          )
        let res = await sweep(false)
        if (this.finished) return
        if (!res.ok) {
          console.warn(
            `WebGPU sweep stopped (${res.reason}), continuing on the CPU`
          )
          return startCPU(false)
        }
        let top: SolverBuild[] = []
        const store = plotCfg ? new PlotStore(plotCfg) : undefined
        const topOf = async (candidates: GPUCandidate[]) => {
          const found: SolverBuild[] = []
          let sliceStarted = performance.now()
          for (const [
            i,
            { arts: picked, values, bin },
          ] of candidates.entries()) {
            if (i % 128 === 0 && performance.now() - sliceStarted > 10) {
              await yieldTask()
              if (this.finished) return found
              sliceStarted = performance.now()
            }
            if (!mins.every((m, i) => m <= values[1 + i])) continue
            const artifactIds = picked.map((a) => a.id).filter((id) => id)
            store?.add(values[1 + nCons], values[0], () => artifactIds, bin)
            insertTop(found, { value: values[0], artifactIds }, topN)
          }
          return found
        }
        top = await topOf(res.candidates)
        if (this.finished) return
        // (a build within the shader's f32 slack of a constraint, yet short of it in f64, can raise
        // the second sweep's cutoff past every build that meets the constraints: swept again from
        // the threshold)
        if (!store && top.length < topN && res.raised) {
          res = await sweep(true)
          if (this.finished) return
          if (!res.ok) {
            console.warn(
              `WebGPU sweep stopped (${res.reason}), continuing on the CPU`
            )
            return startCPU(false)
          }
          top = await topOf(res.candidates)
          if (this.finished) return
        }
        if (
          this.coverage &&
          !cpuHedge &&
          !plotMode &&
          topN === 1 &&
          !res.raised
        ) {
          // Include near misses in the bound, even when an f64 requirement rejected them.
          let upper: number | undefined
          for (const { values } of res.candidates)
            upper = Math.max(upper ?? Number.NEGATIVE_INFINITY, values[0])
          this.coverage.completed(setup.arts, upper)
        }
        status.total = res.tested + (res.skipped ?? 0)
        status.tested = res.tested
        status.failed = res.failed
        status.skipped = res.skipped ?? 0
        finish(
          top,
          plotCfg && store
            ? mergePlot([store.data()], plotCfg.scale)
            : undefined
        )
      } catch (e) {
        // (device lost, ...): the CPU workers take over
        if (this.finished) return
        console.warn('WebGPU solver stopped:', e)
        startCPU(false)
      }
    }

    const onMessage = (w: SteadyWorker, r: WorkerResult) => {
      if (this.finished) return
      if (r.resultType === 'err' && r.run !== run) return fail(workerError(r))
      if (r.run !== run) return
      if (w === leadWorker && this.leadTimer !== undefined) {
        clearTimeout(this.leadTimer)
        this.leadTimer = undefined
      }
      // the lead is alive and still preparing the work
      if (r.resultType === 'started') return
      if (r.resultType === 'prepared') {
        if (waitForCPU) {
          this.waitingLead = w
          if (r.fullTotal >= this.gpuMinTotal) {
            this.busy.delete(w)
            void raceGPU(r.setup, r.plot, r.fullTotal)
          } else proceed()
        }
        return
      }
      if (r.resultType !== 'err') this.busy.delete(w)
      switch (r.resultType) {
        case 'ready': {
          starting.delete(w)
          ready.push(w)
          idle.push(w)
          if (!r.lead) break
          const { items, total, local, setup } = r.lead
          plot = r.lead.plot
          status.total = total
          if (gpuRacing && !cpuHedge) leadSkipped += r.lead.skipped ?? 0
          else status.skipped += r.lead.skipped ?? 0
          if (local) {
            status.tested += local.tested
            status.failed += local.failed
            status.skipped += local.skipped
            return finish(
              local.builds,
              plot ? (local.plotData ?? {}) : undefined
            )
          }
          if (!setup) return fail(new Error('Worker Error: missing setup'))
          leadReady = true
          chunkSize = chunkSizeFor(total, this.numWorkers)
          items.forEach(route)
          // Helpers join for large problems, starting from the lead's preprocessed setup
          const helpers =
            Math.min(
              this.numWorkers,
              Math.max(items.length, Math.ceil(total / chunkSize))
            ) - 1
          spawnHelpers = () => {
            spawnHelpers = undefined
            const available = this.claimHelpers?.(helpers) ?? helpers
            for (let i = 0; i < available; i++) {
              const h = acquireWorker()
              attach(h)
              starting.add(h)
              post(h, { command: 'init', run, lead: false, setup })
            }
          }
          // (while the GPU sweeps, they start only if it fails or looks slow)
          if (!gpuRacing || cpuHedge) spawnHelpers()
          break
        }
        case 'work':
          idle.push(w)
          status.tested += r.tested
          status.failed += r.failed
          status.skipped += r.skipped
          r.items.forEach(route)
          if (r.buildValues) report(w, r.buildValues)
          break
        case 'finalized':
          finals.push(r)
          if (finals.length === ready.length) {
            finish(
              mergeBuilds(
                finals.map((f) => f.builds),
                topN
              ),
              plot
                ? mergePlot(
                    finals.map((f) => f.plotData ?? {}),
                    plot.scale
                  )
                : undefined
            )
          }
          return
        case 'err':
          return fail(workerError(r))
      }
      pump()
    }
    const attach = (w: SteadyWorker) => {
      w.onmessage = (e: MessageEvent<WorkerResult>) => onMessage(w, e.data)
      w.onerror = (e) =>
        fail(
          e.message
            ? workerError(workerFailure(e, ''))
            : new Error(
                'Could not load optimizer worker — try refreshing the page'
              )
        )
      this.workers.push(w)
    }

    const startLead = (attempt: number) => {
      const lead = attempt ? newWorker() : acquireWorker()
      leadWorker = lead
      attach(lead)
      this.leadTimer = setTimeout(() => {
        if (this.finished || lead !== leadWorker) return
        lead.onmessage = null
        lead.onerror = null
        lead.terminate()
        this.busy.delete(lead)
        this.workers = this.workers.filter((w) => w !== lead)
        if (attempt) fail(new Error('The optimizer worker did not start'))
        else startLead(1)
      }, LEAD_TIMEOUT_MS)
      post(lead, {
        command: 'init',
        run,
        lead: true,
        problem,
        localMax: LOCAL_MAX,
        waitForCPU,
        gpuMinTotal: this.gpuMinTotal,
      })
    }
    startLead(0)
  }

  /** Tracks number of builds processed per second. Returns a cleanup function. */
  private trackBuildsPerSecond() {
    let lastTime = performance.now(),
      lastTested = this.status.tested,
      lastSkipped = this.status.skipped
    const id = setInterval(() => {
      const now = performance.now()
      const elapsed = (now - lastTime) / 1000
      if (elapsed > 0) {
        this.status.testedPerSecond =
          (this.status.tested - lastTested) / elapsed
        this.status.skippedPerSecond =
          (this.status.skipped - lastSkipped) / elapsed
      }
      lastTime = now
      lastTested = this.status.tested
      lastSkipped = this.status.skipped
    }, 1000)
    return () => clearInterval(id)
  }
}

/** The browser can run the optimizer on the GPU (WebGPU) */
export function optimizerGpuSupported(): boolean {
  return !!globalThis.navigator?.gpu
}
const GPU_SETTING = 'go_opt_gpu'
/** The event sent when the GPU setting changes (see `setOptimizerGpuEnabled`) */
export const OPTIMIZER_GPU_EVENT = 'go-opt-gpu'
/**
 * The user's setting for the Optimize tab: use the GPU when the browser can (off by default: the
 * CPU's pruned search beats the GPU's full sweep on most single-character searches). Team
 * Optimize always uses the GPU (`gpu: true`).
 */
export function optimizerGpuEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(GPU_SETTING) === 'on'
  } catch {
    return false
  }
}
export function setOptimizerGpuEnabled(on: boolean) {
  try {
    if (on) globalThis.localStorage?.setItem(GPU_SETTING, 'on')
    else globalThis.localStorage?.removeItem(GPU_SETTING)
  } catch {
    // (no storage: the setting lasts for this page only)
  }
  globalThis.dispatchEvent?.(new Event(OPTIMIZER_GPU_EVENT))
}
