import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { precompute } from '@genshin-optimizer/gi/wr'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
  DynMinMax,
  MinMax,
} from '../common.js'
import { countBuilds } from '../common.js'
import { nodeRangeEvaluator } from '../ranges.js'
import type { PlotConfig, Setup } from '../type.js'
import type { ExclusionMasks } from './exclusion.js'
import {
  acquireGpuSweep,
  getCachedPipeline,
  getSharedDevice,
  gpuPageVisible,
} from './gpuDevice.js'
import {
  BACKGROUND_DISPATCH_BUILDS,
  BACKGROUND_SLICE_MS,
  BUFFER,
  DISPATCH_BUILDS,
  MAP_READ,
  MAX_INVOCATIONS,
  PARAMS_BYTES,
  SLICE_MS,
} from './gpuDispatch.js'
import type { GPUSetRulesOverride, SetRules } from './gpuSetRules.js'
import { dec, setRulesFor } from './gpuSetRules.js'
import {
  BUCKETS,
  CANDIDATE_CAP,
  REL,
  shaderSource,
  WORKGROUP,
} from './gpuShader.js'
import { readKeys } from './SolverWorker.js'
import { yieldTask } from './yieldTask.js'

/** A candidate's plot bin when it has none (out of range) */
const NO_BIN = 0xffffffff

const NO_SET = 0xffffffff

/** `bin`: the build's plot bin, per the GPU (none: out of range, or no plot) */
export type GPUCandidate = {
  arts: ArtifactBuildData[]
  values: number[]
  bin?: number
}

export type GPURun =
  | {
      ok: true
      tested: number
      failed: number
      candidates: GPUCandidate[]
      /** The second sweep was cut at the first's best builds, above the threshold */
      raised?: boolean
    }
  | { ok: false; reason: 'too-large' | 'overflow' }

export class GPUSolver {
  private readonly device: GPUDevice
  private readonly deviceLost: { value: boolean }
  private readonly pipeline: GPUComputePipeline
  private readonly keys: string[]
  private readonly K: number
  /** Table row of each artifact (by object: ids are not unique, '' marks empty slots) */
  private readonly rowOf: Map<ArtifactBuildData, number>
  private readonly table: GPUBuffer
  /** The table's values (f32), and where its two range rows start (see `run`) */
  private readonly tableData: Float32Array
  private readonly rangeRows: number
  private readonly params: GPUBuffer
  private readonly counters: GPUBuffer
  private readonly out: GPUBuffer
  /** u32 per candidate in `out`: its build (two), then its plot bin when plotting */
  private readonly stride: number
  /** Per plot bin: the best value (encoded, see `enc`), then the number of candidates taken */
  private readonly bins?: GPUBuffer
  private readonly plotLen: number
  /** Set rules: each table row's set index, then the allowed piece counts per set index */
  private readonly rules?: GPUBuffer
  private readonly setRules?: SetRules
  private readonly ruleMaskOffset: number
  /** Target floor extracted from constraints equal to `optTarget` (applied dynamically in Params) */
  private readonly floorMin: number
  /** Per bucket: the best value (encoded), then (set rules) the number of allowed builds */
  private readonly wg: GPUBuffer
  private readonly evaluate: ReturnType<typeof precompute<5>>
  /** The target's range for given stat ranges (to choose the free slot, see `run`) */
  private readonly targetRange: (reads: DynMinMax) => MinMax[]
  private readonly base: Record<string, number>
  private readonly topN: number
  /** Scales DISPATCH_BUILDS down on huge shaders (e.g. 4,000+ lines) so slices stay within ~4-8 ms */
  private readonly shaderComplexity: number
  /** Carry calibrated slice size across repeated `run()` calls on a reused GPUSolver */
  private lastPerSlice = 1

  /**
   * `undefined` when WebGPU is unavailable or the formula cannot be compiled. With `rules`, only
   * the builds they allow are part of the search (see `exclusion.ts`). Pass `forceRules: true`
   * when reusing one compiled pipeline across varying set rules via `run(..., { rules })`.
   */
  static async create(
    setup: Setup,
    plot: PlotConfig | undefined,
    rules?: ExclusionMasks,
    { forceRules = false }: { forceRules?: boolean } = {}
  ): Promise<GPUSolver | undefined> {
    const shared = await getSharedDevice()
    if (!shared || shared.lost.value) return undefined
    const { device, lost } = shared
    const nodes = [
      setup.optTarget,
      ...setup.constraints.map((c) => c.value),
      ...(setup.plotBase ? [setup.plotBase] : []),
    ]
    const cheapNodes: OptNode[] = []
    const cheapMins: number[] = []
    let floorMin = Number.NEGATIVE_INFINITY
    for (const c of setup.constraints) {
      if (c.value === setup.optTarget) {
        if (c.min > floorMin) floorMin = c.min
      } else {
        cheapNodes.push(c.value)
        cheapMins.push(c.min)
      }
    }
    const shaderNodes = [
      setup.optTarget,
      ...cheapNodes,
      ...(setup.plotBase ? [setup.plotBase] : []),
    ]
    const setRules = setRulesFor(setup, rules, forceRules)
    const keys = readKeys(nodes)
    const src = shaderSource(
      shaderNodes,
      cheapMins,
      keys,
      setup.arts,
      setup.plotBase ? plot : undefined,
      setRules
        ? { rainbow: setRules.rainbow, noFour: setRules.noFour }
        : undefined
    )
    if (!src) return undefined
    let pipeline: GPUComputePipeline
    try {
      pipeline = await getCachedPipeline(device, src)
    } catch {
      return undefined
    }
    if (lost.value) return undefined
    const shaderLines = src.split('\n').length
    return new GPUSolver(
      device,
      lost,
      pipeline,
      nodes,
      keys,
      setup,
      plot,
      setRules,
      floorMin,
      shaderLines
    )
  }

  private constructor(
    device: GPUDevice,
    deviceLost: { value: boolean },
    pipeline: GPUComputePipeline,
    nodes: OptNode[],
    keys: string[],
    setup: Setup,
    plot: PlotConfig | undefined,
    setRules: SetRules | undefined,
    floorMin: number,
    shaderLines: number
  ) {
    this.device = device
    this.deviceLost = deviceLost
    this.pipeline = pipeline
    this.topN = setup.topN
    this.keys = keys
    this.K = keys.length
    this.setRules = setRules
    this.floorMin = floorMin
    this.shaderComplexity = Math.max(1, Math.round(shaderLines / 500))

    const arts = allArtifactSlotKeys.flatMap((slot) => setup.arts.values[slot])
    this.rowOf = new Map(arts.map((art, i) => [art, i]))
    // (two more rows: the fifth slot's lowest and highest value of each stat, written per run)
    const table = new Float32Array(Math.max(1, (arts.length + 2) * this.K))
    arts.forEach((art, i) =>
      this.keys.forEach((k, j) => (table[i * this.K + j] = art.values[k] ?? 0))
    )
    this.tableData = table
    this.rangeRows = arts.length * this.K
    this.ruleMaskOffset = arts.length
    this.table = this.buffer(table.byteLength, BUFFER.STORAGE | BUFFER.COPY_DST)
    device.queue.writeBuffer(this.table, 0, table)
    this.params = this.buffer(PARAMS_BYTES, BUFFER.UNIFORM | BUFFER.COPY_DST)
    this.counters = this.buffer(
      8,
      BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.COPY_SRC
    )
    const plotting = !!(setup.plotBase && plot)
    this.stride = plotting ? 3 : 2
    this.out = this.buffer(
      CANDIDATE_CAP * this.stride * 4,
      BUFFER.STORAGE | BUFFER.COPY_SRC
    )
    this.wg = this.buffer(
      BUCKETS * 4 * (setRules ? 2 : 1),
      BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST
    )
    // (few storage buffers: devices allow 8 per shader by default)
    if (setRules) {
      const data = new Uint32Array(arts.length + setRules.masks.length)
      arts.forEach((art, i) => (data[i] = setRules.index.get(art.set) ?? 0))
      data.set(setRules.masks, arts.length)
      this.rules = this.buffer(
        data.byteLength,
        BUFFER.STORAGE | BUFFER.COPY_DST
      )
      device.queue.writeBuffer(this.rules, 0, data)
    }
    this.plotLen = plotting ? plot!.len : 0
    if (plotting)
      this.bins = this.buffer(
        Math.max(8, this.plotLen * 8),
        BUFFER.STORAGE | BUFFER.COPY_DST
      )
    this.targetRange = nodeRangeEvaluator([nodes[0]])
    this.base = setup.arts.base
    this.evaluate = precompute(
      nodes,
      setup.arts.base,
      (f) => f.path[1] as string,
      5
    )
  }

  /** Destroy this solver's GPU buffers (keeps the shared GPUDevice and pipeline cache warm). */
  destroy() {
    this.table.destroy()
    this.params.destroy()
    this.counters.destroy()
    this.out.destroy()
    this.wg.destroy()
    this.rules?.destroy()
    this.bins?.destroy()
  }

  /**
   * Brute-force `arts` (a subset of the setup artifacts, same objects). Returns candidate builds,
   * already evaluated exactly; the caller applies constraints/threshold/plot bins to them.
   */
  async run(
    arts: ArtifactsBySlot,
    threshold: number,
    onProgress?: (fraction: number) => void,
    collect = false,
    background = false,
    options?: {
      floor?: number
      rules?: GPUSetRulesOverride
      /** Cut the second sweep at the threshold only, not at the first sweep's best builds */
      exhaustive?: boolean
    }
  ): Promise<GPURun> {
    const releaseSweep = await acquireGpuSweep()
    try {
      return await this.runExclusive(
        arts,
        threshold,
        onProgress,
        collect,
        background,
        options
      )
    } finally {
      releaseSweep()
    }
  }

  private async runExclusive(
    arts: ArtifactsBySlot,
    threshold: number,
    onProgress?: (fraction: number) => void,
    collect = false,
    background = false,
    options?: {
      floor?: number
      rules?: GPUSetRulesOverride
      /** Cut the second sweep at the threshold only, not at the first sweep's best builds */
      exhaustive?: boolean
    }
  ): Promise<GPURun> {
    if (this.deviceLost.value) throw new Error('WebGPU device lost')
    // The innermost (free) slot: the one whose pieces move the target least. Each invocation
    // bounds its prefix's builds (four pieces fixed) over that slot, and a tight bound skips
    // more of them.
    const slotLists = allArtifactSlotKeys.map((slot) => arts.values[slot])
    const free = this.freeSlot(slotLists)
    const lists = [
      ...slotLists
        .filter((_, i) => i !== free)
        .sort((a, b) => a.length - b.length),
      slotLists[free],
    ]
    // Candidates are re-evaluated with their pieces in one fixed order (slots by size, as the
    // sweep used to be ordered): the sums' rounding, and so every value to the last bit, does
    // not depend on which slot the sweep left free
    const scoreOrder = [...slotLists].sort((a, b) => a.length - b.length)
    const toScore = scoreOrder.map((list) => lists.indexOf(list))
    const n = lists.map((l) => l.length)
    const outer = n[0] * n[1] * n[2] * n[3]
    if (!outer || !n[4])
      return { ok: true, tested: 0, failed: 0, candidates: [] }
    if (outer >= 2 ** 31) return { ok: false, reason: 'too-large' }
    const total = countBuilds(arts)

    // Dynamic set-rule override (reuses the same compiled pipeline and rules buffer)
    let rainbowMask = this.setRules?.rainbow ?? 0x3f
    let noFourMask = this.setRules?.noFour ?? rainbowMask
    let reqSet0 = NO_SET,
      reqMin0 = 0,
      reqSet1 = NO_SET,
      reqMin1 = 0
    let forbid0a = NO_SET,
      forbid0b = NO_SET,
      forbid1a = NO_SET,
      forbid1b = NO_SET
    if (options?.rules && this.rules && this.setRules) {
      const ov = options.rules
      const { index, masks } = this.setRules
      const defMask = ov.defaultMask ?? 0x3f
      const nextMasks = new Uint32Array(masks.length).fill(defMask)
      if (ov.sets) {
        for (const [set, mask] of Object.entries(ov.sets)) {
          if (mask === undefined) continue
          const idx = index.get(set)
          if (idx !== undefined) nextMasks[idx] = mask
        }
      }
      this.device.queue.writeBuffer(
        this.rules,
        this.ruleMaskOffset * 4,
        nextMasks
      )
      rainbowMask = ov.rainbow
      noFourMask = ov.noFour ?? ov.rainbow
      if (ov.req?.[0]) {
        const idx = index.get(ov.req[0][0])
        if (idx === undefined)
          return { ok: true, tested: 0, failed: 0, candidates: [] }
        reqSet0 = idx
        reqMin0 = ov.req[0][1]
      }
      if (ov.req?.[1]) {
        const idx = index.get(ov.req[1][0])
        if (idx === undefined)
          return { ok: true, tested: 0, failed: 0, candidates: [] }
        reqSet1 = idx
        reqMin1 = ov.req[1][1]
      }
      if (ov.forbidPairs?.[0]) {
        const a = index.get(ov.forbidPairs[0][0])
        const b = index.get(ov.forbidPairs[0][1])
        if (a !== undefined && b !== undefined) {
          forbid0a = a
          forbid0b = b
        }
      }
      if (ov.forbidPairs?.[1]) {
        const a = index.get(ov.forbidPairs[1][0])
        const b = index.get(ov.forbidPairs[1][1])
        if (a !== undefined && b !== undefined) {
          forbid1a = a
          forbid1b = b
        }
      }
    }

    const floor = options?.floor ?? this.floorMin
    const hasFloor = Number.isFinite(floor) ? 1 : 0
    const floor5 = hasFloor
      ? Math.fround(floor - (Math.abs(floor) * 1e-5 + 1e-6))
      : -3e38
    const floor4 = hasFloor
      ? Math.fround(floor - (Math.abs(floor) * 1e-4 + 1e-6))
      : -3e38

    // Per-level artifact rows
    const offsets: number[] = []
    const rows: number[] = []
    for (const list of lists) {
      offsets.push(rows.length)
      for (const art of list) rows.push(this.rowOf.get(art)!)
    }
    // Each stat's range over the fifth (largest) slot: the shader bounds every build of a
    // prefix (four pieces fixed) with it, from the table's own f32 values
    const { K, tableData } = this
    if (K > 0) {
      const ranges = new Float32Array(2 * K)
      ranges.fill(Number.POSITIVE_INFINITY, 0, K)
      ranges.fill(Number.NEGATIVE_INFINITY, K)
      for (const art of lists[4]) {
        const row = this.rowOf.get(art)! * K
        for (let k = 0; k < K; k++) {
          const v = tableData[row + k]
          if (v < ranges[k]) ranges[k] = v
          if (v > ranges[K + k]) ranges[K + k] = v
        }
      }
      this.device.queue.writeBuffer(this.table, this.rangeRows * 4, ranges)
    }
    const slotRows = this.buffer(
      rows.length * 4,
      BUFFER.STORAGE | BUFFER.COPY_DST
    )
    this.device.queue.writeBuffer(slotRows, 0, new Uint32Array(rows))

    const batches: { start: number; count: number; wx: number; wy: number }[] =
      []
    const dispatchBuilds = Math.max(
      1 << 20,
      Math.floor(
        (background ? BACKGROUND_DISPATCH_BUILDS : DISPATCH_BUILDS) /
          this.shaderComplexity
      )
    )
    const perDispatch = Math.max(
      WORKGROUP,
      Math.min(
        MAX_INVOCATIONS,
        Math.floor(dispatchBuilds / n[4] / WORKGROUP) * WORKGROUP
      )
    )
    for (let start = 0; start < outer; start += perDispatch) {
      const count = Math.min(perDispatch, outer - start)
      const groups = Math.ceil(count / WORKGROUP)
      const wx = Math.min(groups, 65535),
        wy = Math.ceil(groups / wx)
      batches.push({ start, count, wx, wy })
    }
    const buffers: (GPUBuffer | undefined)[] = [
      this.params,
      this.table,
      slotRows,
      this.wg,
      this.counters,
      this.out,
      this.bins,
      this.rules,
    ]
    const bind = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: buffers.flatMap((buffer, binding) =>
        buffer ? [{ binding, resource: { buffer } }] : []
      ),
    })
    const submit = (
      b: (typeof batches)[number],
      mode: number,
      thr: number,
      countFailed: boolean
    ) => {
      const p = new ArrayBuffer(PARAMS_BYTES),
        u = new Uint32Array(p),
        f = new Float32Array(p)
      u.set([
        n[0],
        n[1],
        n[2],
        n[3],
        n[4],
        offsets[0],
        offsets[1],
        offsets[2],
        offsets[3],
        offsets[4],
      ])
      u.set([b.start, b.count, 0, mode, CANDIDATE_CAP, countFailed ? 1 : 0], 10)
      f[16] = Math.fround(thr)
      f[17] = floor5
      f[18] = floor4
      u[19] = hasFloor
      u[20] = this.rangeRows
      u[21] = this.ruleMaskOffset
      u[22] = rainbowMask >>> 0
      u[23] = noFourMask >>> 0
      u[24] = reqSet0 >>> 0
      u[25] = reqMin0 >>> 0
      u[26] = reqSet1 >>> 0
      u[27] = reqMin1 >>> 0
      u[28] = forbid0a >>> 0
      u[29] = forbid0b >>> 0
      u[30] = forbid1a >>> 0
      u[31] = forbid1b >>> 0
      this.device.queue.writeBuffer(this.params, 0, p)
      const enc = this.device.createCommandEncoder()
      const pass = enc.beginComputePass()
      pass.setPipeline(this.pipeline)
      pass.setBindGroup(0, bind)
      pass.dispatchWorkgroups(b.wx, b.wy)
      pass.end()
      this.device.queue.submit([enc.finish()])
    }
    /** The progress a pass reports (`onProgress`): from `base`, `span` for all its dispatches */
    let doneDispatches = 0
    let progress = { base: 0, span: 0.5 }
    const inPage = typeof document !== 'undefined'
    const targetSliceMs = background ? BACKGROUND_SLICE_MS : SLICE_MS
    const dispatch = async (
      mode: number,
      thr: number,
      countFailed: boolean
    ) => {
      doneDispatches = 0
      const paced = () =>
        background ||
        (inPage ? document.visibilityState === 'visible' : gpuPageVisible)
      // Tiny sweeps (1-2 batches) already fit well under a single frame budget; skip intermediate
      // onSubmittedWorkDone IPC round-trips and submit directly before readback.
      if (batches.length <= 2) {
        for (let b = 0; b < batches.length; b++)
          submit(batches[b], mode, thr, countFailed)
        doneDispatches = batches.length
        return
      }
      // Double-buffered slices (at most two queued): the browser's own GPU work (drawing the
      // page) runs between slices, while the next slice is already queued during IPC completion
      // callbacks so the GPU never drains idle on every slice. (`dispatchBuilds` already scales
      // per-batch work by `shaderComplexity`, so `maxSlice` does not divide by it again.)
      const maxSlice = 64
      const queued: { count: number; done: Promise<number> }[] = []
      let i = 0,
        perSlice = Math.max(1, Math.min(this.lastPerSlice, maxSlice)),
        last = performance.now()
      const retire = async () => {
        const { count, done } = queued.shift()!
        const at = await done
        if (this.deviceLost.value) throw new Error('WebGPU device lost')
        doneDispatches += count
        onProgress?.(
          progress.base + (progress.span * doneDispatches) / batches.length
        )
        // the time between two slices finishing is about the GPU time of one: aim at targetSliceMs.
        // Smooth growth (at most 2x per step, capped by `maxSlice`) so leaving a heavily-pruned
        // region into a dense region cannot suddenly stack a 100+ ms GPU frame stall.
        const ms = Math.max(0.5, at - last)
        last = at
        const nextSlice = Math.round((count * targetSliceMs) / ms)
        perSlice = Math.max(1, Math.min(maxSlice, count * 2, nextSlice))
        this.lastPerSlice = perSlice
      }
      while (i < batches.length) {
        if (!paced()) {
          doneDispatches += batches.length - i
          for (; i < batches.length; i++)
            submit(batches[i], mode, thr, countFailed)
          break
        }
        const start = i
        for (const end = Math.min(batches.length, i + perSlice); i < end; i++)
          submit(batches[i], mode, thr, countFailed)
        queued.push({
          count: i - start,
          done: this.device.queue
            .onSubmittedWorkDone()
            .then(() => performance.now()),
        })
        if (queued.length >= 2) {
          await retire()
          if (background && inPage) await yieldTask()
        }
      }
      while (queued.length) await retire()
    }

    // pass 0: cutoff that at least `topN` distinct builds reach (bucket maxima)
    const wgWords = BUCKETS * (this.rules ? 2 : 1)
    this.device.queue.writeBuffer(this.wg, 0, new Uint32Array(wgWords))
    if (this.bins)
      this.device.queue.writeBuffer(
        this.bins,
        0,
        new Uint32Array(Math.max(2, 2 * this.plotLen))
      )
    this.device.queue.writeBuffer(this.counters, 0, new Uint32Array([0, 0]))
    // (collecting while sweeping: not when plotting, whose candidates depend on each bin's best)
    const collecting = collect && !this.bins
    progress = { base: 0, span: collecting ? 1 : 0.5 }
    await dispatch(collecting ? 2 : 0, 0, true)
    const [wgRaw, cnt0] = await this.read([
      [this.wg, wgWords * 4],
      [this.counters, 8],
    ])
    const wgMax = new Uint32Array(wgRaw, 0, BUCKETS)
    const failed = new Uint32Array(cnt0)[1]
    /** The builds that met the constraints, all collected (`collecting`) */
    const collected = new Uint32Array(cnt0)[0]
    // allowed builds: counted by the shader when set rules apply (excluded ones are not part of
    // the search), all of them otherwise
    let tested = total
    if (this.rules) {
      tested = 0
      for (const c of new Uint32Array(wgRaw, BUCKETS * 4, BUCKETS)) tested += c
    }
    const best = new Array<number>(this.topN).fill(Number.NEGATIVE_INFINITY)
    for (let i = 0; i < wgMax.length; i++) {
      if (!wgMax[i]) continue // empty bucket
      const v = dec(wgMax[i])
      // (-3e38: a workgroup without any valid build)
      if (!(v > -3e38) || !(v > best[this.topN - 1])) continue
      let j = this.topN - 1
      while (j > 0 && best[j - 1] < v) {
        best[j] = best[j - 1]
        j--
      }
      best[j] = v
    }
    // No build meets the constraints, not even within the shader's f32 slack: there is nothing to
    // collect, and the second sweep is skipped. (Each step of Team Optimize asks its member to
    // beat its current build, and most of the time nothing does.)
    if (!(best[0] > Number.NEGATIVE_INFINITY)) {
      slotRows.destroy()
      onProgress?.(1)
      return { ok: true, tested, failed, candidates: [] }
    }
    let found = collected
    let raised = false
    if (!collecting || collected > CANDIDATE_CAP) {
      let cut = options?.exhaustive
        ? threshold
        : Math.max(threshold, best[this.topN - 1])
      raised = cut > threshold
      cut = Number.isFinite(cut) ? cut - Math.abs(cut) * REL : -3e38
      // pass 1: candidates
      progress = collecting ? { base: 1, span: 0 } : { base: 0.5, span: 0.5 }
      this.device.queue.writeBuffer(this.counters, 0, new Uint32Array([0, 0]))
      await dispatch(1, cut, false)
      found = new Uint32Array((await this.read([[this.counters, 8]]))[0])[0]
    }
    if (found > CANDIDATE_CAP) {
      slotRows.destroy()
      console.warn(`WebGPU sweep: ${found} candidates, over ${CANDIDATE_CAP}`)
      return { ok: false, reason: 'overflow' }
    }
    const { stride } = this
    const pairs = new Uint32Array(
      found
        ? (await this.read([[this.out, found * stride * 4]]))[0]
        : new ArrayBuffer(0)
    )
    slotRows.destroy()
    const candidates: GPUCandidate[] = []
    let sliceStarted = performance.now()
    for (let c = 0; c < found; c++) {
      // Bound each exact-eval slice on the page thread so UI stays responsive.
      if (inPage && c % 32 === 0 && performance.now() - sliceStarted > 10) {
        await yieldTask()
        if (this.deviceLost.value) throw new Error('WebGPU device lost')
        sliceStarted = performance.now()
      }
      let r = pairs[stride * c]
      const i3 = r % n[3]
      r = Math.floor(r / n[3])
      const i2 = r % n[2]
      r = Math.floor(r / n[2])
      const i1 = r % n[1]
      const i0 = Math.floor(r / n[1])
      const picked = [
        lists[0][i0],
        lists[1][i1],
        lists[2][i2],
        lists[3][i3],
        lists[4][pairs[stride * c + 1]],
      ]
      const bin = stride > 2 ? pairs[stride * c + 2] : NO_BIN
      const ordered = toScore.map((i) => picked[i])
      candidates.push({
        arts: ordered,
        values: this.evaluate(ordered as typeof ordered & { length: 5 }),
        bin: bin === NO_BIN ? undefined : bin,
      })
    }
    return { ok: true, tested, failed, candidates, raised }
  }

  /**
   * The slot that moves the target least: the target's range with that slot's pieces free and
   * every other slot at its middle (per stat). Ties: the largest slot.
   */
  private freeSlot(slotLists: ArtifactBuildData[][]): number {
    const { keys } = this
    const ranges = slotLists.map((list) => {
      const r: Record<string, MinMax> = {}
      for (const k of keys) {
        let min = Number.POSITIVE_INFINITY,
          max = Number.NEGATIVE_INFINITY
        for (const art of list) {
          const v = art.values[k] ?? 0
          if (v < min) min = v
          if (v > max) max = v
        }
        r[k] = list.length ? { min, max } : { min: 0, max: 0 }
      }
      return r
    })
    let best = -1,
      bestWidth = Number.POSITIVE_INFINITY
    slotLists.forEach((list, s) => {
      if (!list.length) return
      const reads: DynMinMax = {}
      for (const k of keys) {
        let mid = this.base[k] ?? 0
        for (let t = 0; t < ranges.length; t++)
          if (t !== s) mid += (ranges[t][k].min + ranges[t][k].max) / 2
        reads[k] = { min: mid + ranges[s][k].min, max: mid + ranges[s][k].max }
      }
      const [{ min, max }] = this.targetRange(reads)
      const width = max - min
      if (
        width < bestWidth ||
        (width === bestWidth &&
          best >= 0 &&
          list.length > slotLists[best].length) ||
        (!(width >= 0) && best < 0)
      ) {
        best = s
        bestWidth = Number.isFinite(width) ? width : Number.POSITIVE_INFINITY
      }
    })
    if (best >= 0) return best
    // (no usable widths): the largest slot, as before
    let largest = 0
    slotLists.forEach((list, s) => {
      if (list.length > slotLists[largest].length) largest = s
    })
    return largest
  }

  private buffer(size: number, usage: number) {
    return this.device.createBuffer({
      size: Math.max(4, Math.ceil(size / 4) * 4),
      usage,
    })
  }
  /** Read several buffers (`[buffer, bytes]`) back in one round trip */
  private async read(parts: [GPUBuffer, number][]): Promise<ArrayBuffer[]> {
    const sizes = parts.map(([, size]) => Math.ceil(size / 4) * 4)
    const dst = this.buffer(
      sizes.reduce((a, b) => a + b, 0),
      BUFFER.MAP_READ | BUFFER.COPY_DST
    )
    const enc = this.device.createCommandEncoder()
    let offset = 0
    parts.forEach(([src], i) => {
      if (sizes[i]) enc.copyBufferToBuffer(src, 0, dst, offset, sizes[i])
      offset += sizes[i]
    })
    this.device.queue.submit([enc.finish()])
    try {
      await dst.mapAsync(MAP_READ)
      const all = dst.getMappedRange()
      offset = 0
      const out = parts.map(([, size], i) => {
        const data = all.slice(offset, offset + size)
        offset += sizes[i]
        return data
      })
      dst.unmap()
      return out
    } finally {
      dst.destroy()
    }
  }
}

export const testing = { shaderSource }
