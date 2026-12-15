import { objKeyMap } from '@genshin-optimizer/common/util'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
  DynMinMax,
  MinMax,
} from '../common.js'
import { countBuilds } from '../common.js'
import { CANDIDATE_CAP } from './gpuShader.js'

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
      skipped?: number
      /** The second sweep was cut above the threshold. */
      raised?: boolean
    }
  | { ok: false; reason: 'too-large' | 'overflow' }

type Sweep = (
  arts: ArtifactsBySlot,
  onProgress?: (fraction: number) => void
) => Promise<GPURun>

/** Partition by the first slot outside the proven pool, so even multiple additions occur once. */
export function remainingBuilds(
  arts: ArtifactsBySlot,
  covered: ReadonlySet<string>
) {
  const old = objKeyMap(allArtifactSlotKeys, (slot) =>
    arts.values[slot].filter((a) => a.id && covered.has(a.id))
  )
  const skipped = countBuilds({ base: arts.base, values: old })
  const parts: ArtifactsBySlot[] = []
  if (skipped) {
    const values = { ...arts.values }
    for (const slot of allArtifactSlotKeys) {
      if (old[slot].length === values[slot].length) continue
      const added = values[slot].filter((a) => !a.id || !covered.has(a.id))
      parts.push({ base: arts.base, values: { ...values, [slot]: added } })
      values[slot] = old[slot]
    }
  }
  return { skipped, parts }
}

export async function sweepRemaining(
  arts: ArtifactsBySlot,
  covered: ReadonlySet<string>,
  sweep: Sweep,
  progress?: (fraction: number) => void
): Promise<GPURun> {
  const { skipped, parts } = remainingBuilds(arts, covered)
  if (!skipped) return sweep(arts, progress)
  const remaining = countBuilds(arts) - skipped
  let tested = 0
  let failed = 0
  const candidates: GPUCandidate[] = []
  for (const part of parts) {
    const count = countBuilds(part)
    const result = await sweep(part, (f) =>
      progress?.((tested + count * f) / remaining)
    )
    if (!result.ok) return result
    // A raised cutoff depends on the whole pool, and a near miss in f32 may fail in f64.
    if (
      result.raised ||
      candidates.length + result.candidates.length > CANDIDATE_CAP
    )
      return sweep(arts, progress)
    tested += result.tested
    failed += result.failed
    for (const c of result.candidates) candidates.push(c)
  }
  progress?.(1)
  return { ok: true, tested, failed, skipped, candidates }
}

/**
 * The slot that moves the target least: the target's range with that slot's pieces free and
 * every other slot at its middle (per stat). Ties: the largest slot.
 */
export function freeSlot(
  slotLists: ArtifactBuildData[][],
  keys: string[],
  base: Record<string, number>,
  targetRange: (reads: DynMinMax) => MinMax[]
): number {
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
      let mid = base[k] ?? 0
      for (let t = 0; t < ranges.length; t++)
        if (t !== s) mid += (ranges[t][k].min + ranges[t][k].max) / 2
      reads[k] = { min: mid + ranges[s][k].min, max: mid + ranges[s][k].max }
    }
    const [{ min, max }] = targetRange(reads)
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
