import type { CritOptim, TierOuterGroup } from './exactShared.js'
import { bestCritSplit, critCanBeat } from './exactShared.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt } from './problem.js'
import type { TierPacker } from './tierPacking.js'

export interface UniformLeafCtx {
  problem: KqmProblem
  workBase: Float64Array
  evalStats: Float64Array
  cols: readonly number[]
  steps: readonly number[]
  groups: readonly TierOuterGroup[]
  allPacker: TierPacker
  Wrem: number
  maxCrit: number
  crPos: number
  cdPos: number
  crMono: boolean
  critOpt?: CritOptim
  curCounts: Int32Array
  bestCounts: Int32Array
  leafR: Int32Array
  packCr: Int32Array
  incumbent: KqmScore
  foundBetter: boolean
}

export interface MixedLeafCtx {
  problem: KqmProblem
  workBase: Float64Array
  evalStats: Float64Array
  cols: readonly number[]
  rVals: readonly number[]
  scaleHi: number
  scaleLo: number
  groups: readonly TierOuterGroup[]
  packer5: TierPacker
  packer4: TierPacker
  W5: number
  W4: number
  max5: Int32Array
  max4: Int32Array
  max5Crit: number
  max4Crit: number
  crPos: number
  cdPos: number
  crMono: boolean
  critOpt?: CritOptim
  critOptMixed?: CritOptim
  limitedMask: number
  fitsPlaced: (r5: Int32Array, r4: Int32Array) => boolean
  curR5: Int32Array
  curR4: Int32Array
  bestR5: Int32Array
  bestR4: Int32Array
  leafR: Int32Array
  leaf5: Int32Array
  packCr5: Int32Array
  packCr4: Int32Array
  incumbent: KqmScore
  foundBetter: boolean
}

/**
 * Expands flat-vs-percent splits for a uniform-rarity leaf, checking `allPacker.isPackable`
 * BEFORE calling `scoreAt` / `bestCritSplit` so unpackable leaves cost zero formula evaluations.
 */
export function expandUniformLeaf(
  ctx: UniformLeafCtx,
  idx: number,
  sumOuter: number
): void {
  const {
    problem,
    workBase,
    evalStats,
    cols,
    steps,
    groups,
    allPacker,
    Wrem,
    maxCrit,
    crPos,
    cdPos,
    crMono,
    critOpt,
    curCounts,
    packCr,
  } = ctx

  if (idx === groups.length) {
    const cRem = Wrem - sumOuter
    if (cRem < 0 || cRem > maxCrit) return
    if (critOpt) {
      const loCr = Math.max(0, cRem - critOpt.maxCd)
      const hiCr = Math.min(cRem, critOpt.maxCr)
      let nCr = 0
      for (let rCr = loCr; rCr <= hiCr; rCr++) {
        curCounts[crPos] = rCr
        curCounts[cdPos] = cRem - rCr
        if (allPacker.isPackable(curCounts)) packCr[nCr++] = rCr
      }
      if (nCr === 0) return
      if (nCr === 1) {
        const rCr = packCr[0]
        const rCd = cRem - rCr
        if (cols[crPos] >= 0)
          evalStats[cols[crPos]] = workBase[cols[crPos]] + rCr * steps[crPos]
        if (cols[cdPos] >= 0)
          evalStats[cols[cdPos]] = workBase[cols[cdPos]] + rCd * steps[cdPos]
        const s = scoreAt(problem, evalStats)
        if (betterScore(s, ctx.incumbent)) {
          curCounts[crPos] = rCr
          curCounts[cdPos] = rCd
          ctx.incumbent = s
          ctx.bestCounts.set(curCounts)
          ctx.foundBetter = true
          critOpt.lastHitCr = rCr
        }
        return
      }
      const found = bestCritSplit(
        problem,
        workBase,
        evalStats,
        critOpt,
        cRem,
        (rCr) => {
          curCounts[crPos] = rCr
          curCounts[cdPos] = cRem - rCr
          return allPacker.isPackable(curCounts)
        },
        crMono,
        ctx.incumbent,
        packCr[0],
        packCr[nCr - 1]
      )
      if (found && betterScore(found.score, ctx.incumbent)) {
        curCounts[crPos] = found.rCr
        curCounts[cdPos] = cRem - found.rCr
        ctx.incumbent = found.score
        ctx.bestCounts.set(curCounts)
        ctx.foundBetter = true
      }
    } else if (cRem === 0 && allPacker.isPackable(curCounts)) {
      const s = scoreAt(problem, evalStats)
      if (betterScore(s, ctx.incumbent)) {
        ctx.incumbent = s
        ctx.bestCounts.set(curCounts)
        ctx.foundBetter = true
      }
    }
    return
  }

  const grp = groups[idx]
  const t = ctx.leafR[idx]
  const setPos = (pos: number, r: number) => {
    curCounts[pos] = r
    const c = cols[pos]
    if (c >= 0) evalStats[c] = workBase[c] + r * steps[pos]
  }
  if (grp.flatPos < 0) {
    if (t > grp.maxPct) return
    setPos(grp.pctPos, t)
    expandUniformLeaf(ctx, idx + 1, sumOuter)
    return
  }
  const loF = Math.max(0, t - grp.maxPct)
  const hiF = grp.pctCoversFlat
    ? Math.min(grp.maxFlat, t >> 1)
    : Math.min(grp.maxFlat, t)
  for (let rF = loF; rF <= hiF; rF++) {
    setPos(grp.pctPos, t - rF)
    setPos(grp.flatPos, rF)
    expandUniformLeaf(ctx, idx + 1, sumOuter)
  }
}

/**
 * Expands flat-vs-percent splits for a mixed 5★/4★ leaf, filtering packable `(rCr5, rCr4)` pairs
 * via `packer5.isPackable` / `packer4.isPackable` BEFORE any `scoreAt` / `critCanBeat` call.
 */
export function expandMixedLeaf(
  ctx: MixedLeafCtx,
  idx: number,
  sumR: number,
  sum5: number
): void {
  const {
    problem,
    workBase,
    evalStats,
    cols,
    rVals,
    scaleHi,
    scaleLo,
    groups,
    packer5,
    packer4,
    W5,
    W4,
    max5,
    max4,
    max5Crit,
    max4Crit,
    crPos,
    cdPos,
    crMono,
    critOpt,
    critOptMixed,
    limitedMask,
    fitsPlaced,
    curR5,
    curR4,
    packCr5,
    packCr4,
  } = ctx

  if (idx === groups.length) {
    if (limitedMask && !fitsPlaced(curR5, curR4)) return
    const c5 = W5 - sum5
    const c4 = W4 - (sumR - sum5)
    if (c5 < 0 || c4 < 0 || c5 > max5Crit || c4 > max4Crit) return
    if (critOpt && critOptMixed) {
      const loCr5 = Math.max(0, c5 - max5[cdPos])
      const hiCr5 = Math.min(c5, max5[crPos])
      let n5 = 0
      for (let rCr5 = loCr5; rCr5 <= hiCr5; rCr5++) {
        curR5[crPos] = rCr5
        curR5[cdPos] = c5 - rCr5
        if (packer5.isPackable(curR5)) packCr5[n5++] = rCr5
      }
      if (n5 === 0) return

      const loCr4 = Math.max(0, c4 - max4[cdPos])
      const hiCr4 = Math.min(c4, max4[crPos])
      let n4 = 0
      for (let rCr4 = loCr4; rCr4 <= hiCr4; rCr4++) {
        curR4[crPos] = rCr4
        curR4[cdPos] = c4 - rCr4
        if (packer4.isPackable(curR4)) packCr4[n4++] = rCr4
      }
      if (n4 === 0) return

      const cUnits = 5 * c5 + 4 * c4
      if (n5 * n4 > 2) {
        const minCrU = 5 * packCr5[0] + 4 * packCr4[0]
        const maxCrU = 5 * packCr5[n5 - 1] + 4 * packCr4[n4 - 1]
        if (
          !critCanBeat(
            problem,
            workBase,
            evalStats,
            critOptMixed,
            cUnits,
            crMono,
            ctx.incumbent,
            minCrU,
            maxCrU
          )
        )
          return
      }

      const crCol = cols[crPos]
      const cdCol = cols[cdPos]
      const crVal = rVals[crPos]
      const cdVal = rVals[cdPos]
      for (let i = 0; i < n5; i++) {
        const rCr5 = packCr5[i]
        curR5[crPos] = rCr5
        curR5[cdPos] = c5 - rCr5
        for (let j = 0; j < n4; j++) {
          const rCr4 = packCr4[j]
          curR4[crPos] = rCr4
          curR4[cdPos] = c4 - rCr4
          if (crCol >= 0)
            evalStats[crCol] =
              workBase[crCol] + (rCr5 * scaleHi + rCr4 * scaleLo) * crVal
          if (cdCol >= 0)
            evalStats[cdCol] =
              workBase[cdCol] +
              ((c5 - rCr5) * scaleHi + (c4 - rCr4) * scaleLo) * cdVal
          const s = scoreAt(problem, evalStats)
          if (betterScore(s, ctx.incumbent)) {
            ctx.incumbent = s
            ctx.bestR5.set(curR5)
            ctx.bestR4.set(curR4)
            ctx.foundBetter = true
            critOptMixed.lastHitCr = 5 * rCr5 + 4 * rCr4
          }
        }
      }
    } else if (
      c5 === 0 &&
      c4 === 0 &&
      packer5.isPackable(curR5) &&
      packer4.isPackable(curR4)
    ) {
      const s = scoreAt(problem, evalStats)
      if (betterScore(s, ctx.incumbent)) {
        ctx.incumbent = s
        ctx.bestR5.set(curR5)
        ctx.bestR4.set(curR4)
        ctx.foundBetter = true
      }
    }
    return
  }

  const grp = groups[idx]
  const t5 = ctx.leaf5[idx]
  const t4 = ctx.leafR[idx] - t5
  const setPos = (pos: number, r5: number, r4: number) => {
    curR5[pos] = r5
    curR4[pos] = r4
    const c = cols[pos]
    if (c >= 0)
      evalStats[c] = workBase[c] + (r5 * scaleHi + r4 * scaleLo) * rVals[pos]
  }
  if (grp.flatPos < 0) {
    if (t5 > grp.max5Pct || t4 > grp.max4Pct) return
    setPos(grp.pctPos, t5, t4)
    expandMixedLeaf(ctx, idx + 1, sumR, sum5)
    return
  }
  const lo5F = Math.max(0, t5 - grp.max5Pct)
  const hi5F = grp.pctCoversFlat5
    ? Math.min(grp.max5Flat, t5 >> 1)
    : Math.min(grp.max5Flat, t5)
  const lo4F = Math.max(0, t4 - grp.max4Pct)
  const hi4F = grp.pctCoversFlat4
    ? Math.min(grp.max4Flat, t4 >> 1)
    : Math.min(grp.max4Flat, t4)
  for (let r5F = lo5F; r5F <= hi5F; r5F++) {
    for (let r4F = lo4F; r4F <= hi4F; r4F++) {
      setPos(grp.pctPos, t5 - r5F, t4 - r4F)
      setPos(grp.flatPos, r5F, r4F)
      expandMixedLeaf(ctx, idx + 1, sumR, sum5)
    }
  }
}
