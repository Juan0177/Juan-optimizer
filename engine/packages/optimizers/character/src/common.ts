import { assertUnreachable, objKeyMap } from '@genshin-optimizer/common/util'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dynRead,
  mapFormulas,
  max,
  min,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import {
  addArtRange,
  affineEvaluator,
  computeArtRange,
  computeFullArtRange,
  computeNodeRange,
  nodeRangeEvaluator,
} from './ranges.js'

type MicropassOperation =
  | 'reaffine'
  | 'pruneArtRange'
  | 'pruneNodeRange'
  | 'pruneOrder'

export function pruneAll(
  nodes: OptNode[],
  minimum: number[],
  arts: ArtifactsBySlot,
  numTop: number,
  exclusion: ArtSetExclusion,
  forced: Partial<Record<MicropassOperation, boolean>>
): { nodes: OptNode[]; arts: ArtifactsBySlot } {
  let should = forced
  // (an operation forced off stays off, whatever makes progress)
  const notOff = (ops: Partial<Record<MicropassOperation, true>>) =>
    Object.fromEntries(
      Object.keys(ops)
        .filter((op) => forced[op as MicropassOperation] !== false)
        .map((op) => [op, true])
    )
  /** If `key` makes progress, all operations in `value` should be performed */
  const deps: Record<
    MicropassOperation,
    Partial<Record<MicropassOperation, true>>
  > = {
    pruneOrder: { pruneNodeRange: true },
    pruneArtRange: { pruneNodeRange: true },
    pruneNodeRange: { reaffine: true },
    reaffine: { pruneOrder: true, pruneArtRange: true, pruneNodeRange: true },
  }
  let count = 0
  while (Object.values(should).some((x) => x) && count++ < 20) {
    if (should.pruneOrder) {
      delete should.pruneOrder
      const newArts = pruneOrder(arts, numTop, exclusion)
      if (arts !== newArts) {
        arts = newArts
        should = { ...should, ...notOff(deps.pruneOrder) }
      }
    }
    if (should.pruneArtRange) {
      delete should.pruneArtRange
      const newArts = pruneArtRange(nodes, arts, minimum)
      if (arts !== newArts) {
        arts = newArts
        should = { ...should, ...notOff(deps.pruneArtRange) }
      }
    }
    if (should.pruneNodeRange) {
      delete should.pruneNodeRange
      const newNodes = pruneNodeRange(nodes, arts)
      if (nodes !== newNodes) {
        nodes = newNodes
        should = { ...should, ...notOff(deps.pruneNodeRange) }
      }
    }
    if (should.reaffine) {
      delete should.reaffine
      const { nodes: newNodes, arts: newArts } = reaffine(nodes, arts)
      if (nodes !== newNodes || arts !== newArts) {
        nodes = newNodes
        arts = newArts
        should = { ...should, ...notOff(deps.reaffine) }
      }
    }
  }
  return { nodes, arts }
}

export function pruneExclusion(
  nodes: OptNode[],
  exclusion: ArtSetExclusion
): OptNode[] {
  const maxValues: Partial<Record<keyof typeof exclusion, number>> = {}
  for (const [key, e] of Object.entries(exclusion)) {
    if (!e.includes(4)) continue
    maxValues[key] = e.includes(2) ? 1 : 3
  }
  return mapFormulas(
    nodes,
    (f) => f,
    (f) => {
      if (f.operation !== 'threshold') return f

      const [v, t, pass, fail] = f.operands
      if (v.operation === 'read' && t.operation === 'const') {
        const key = v.path[v.path.length - 1],
          thres = t.value
        if (key in maxValues) {
          const max: number = maxValues[key as keyof typeof maxValues] ?? 0
          if (max < thres) return fail
          if (
            thres === 2 &&
            (exclusion[key as keyof typeof exclusion] ?? []).includes(2)
          )
            return threshold(v, 4, pass, fail)
        }
      }
      return f
    }
  )
}

function reaffine(
  nodes: OptNode[],
  arts: ArtifactsBySlot,
  forceRename = false
): { nodes: OptNode[]; arts: ArtifactsBySlot } {
  const affineNodes = new Set<OptNode>(),
    topLevelAffine = new Set<OptNode>()

  function visit(node: OptNode, isAffine: boolean): OptNode {
    if (isAffine) affineNodes.add(node)
    else
      node.operands.forEach(
        (op) => affineNodes.has(op) && topLevelAffine.add(op)
      )
    return node
  }

  const dynKeys = new Set<string>()

  nodes = mapFormulas(
    nodes,
    (_) => _,
    (f) => {
      const { operation } = f
      switch (operation) {
        case 'read':
          dynKeys.add(f.path[1])
          return visit(f, true)
        case 'add': {
          const affineOps = f.operands.filter((op) => affineNodes.has(op))
          const nonAffineOps = f.operands.filter((op) => !affineNodes.has(op))
          if (nonAffineOps.length === 0) return visit(f, true)
          if (affineOps.length <= 1) return visit(f, false)
          const affine = visit(sum(...affineOps), true)
          return visit(sum(affine, ...nonAffineOps), false)
        }
        case 'mul': {
          const nonConst = f.operands.filter((op) => op.operation !== 'const')
          return visit(
            f,
            nonConst.length === 0 ||
              (nonConst.length === 1 && affineNodes.has(nonConst[0]))
          )
        }
        case 'const':
          return visit(f, true)
        case 'res':
        case 'threshold':
        case 'sum_frac':
        case 'max':
        case 'min':
          return visit(f, false)
        default:
          assertUnreachable(operation)
      }
    }
  )

  nodes
    .filter((node) => affineNodes.has(node))
    .forEach((node) => topLevelAffine.add(node))
  if (
    [...topLevelAffine].every(
      ({ operation }) => operation === 'read' || operation === 'const'
    ) &&
    Object.keys(arts.base).length === dynKeys.size
  )
    return { nodes, arts }

  let current = -1
  function nextDynKey(): string {
    while (dynKeys.has(`${++current}`));
    return `${current}`
  }

  const affine = [...topLevelAffine].filter((f) => f.operation !== 'const')
  const affineMap = new Map(
    affine.map((node) => [
      node as OptNode,
      !forceRename && node.operation === 'read' && node.path[0] === 'dyn'
        ? node
        : dynRead(nextDynKey()),
    ])
  )
  nodes = mapFormulas(
    nodes,
    (f) => affineMap.get(f) ?? f,
    (f) => f
  )

  const affineValues = affineEvaluator([...affineMap.keys()])
  const affineKeys = [...affineMap.values()].map((v) => v.path[1])
  function reaffineArt(stat: DynStat): DynStat {
    const values = affineValues(stat)
    return Object.fromEntries(affineKeys.map((key, i) => [key, values[i]]))
  }
  const result = {
    nodes,
    arts: {
      base: reaffineArt(arts.base),
      values: objKeyMap(allArtifactSlotKeys, (slot) =>
        arts.values[slot].map(({ id, set, values }) => ({
          id,
          set,
          values: reaffineArt(values),
        }))
      ),
    },
  }
  const offsets = Object.entries(reaffineArt({}))
  for (const arts of Object.values(result.arts.values))
    for (const { values } of arts)
      for (const [key, baseValue] of offsets) values[key] -= baseValue
  return result
}

/**
 * Remove artifacts that cannot be in top `numTop` builds.
 *
 * Pass `numTop = Infinity` to disable (e.g. when plotting, where every build that is the best
 * at some plot value matters, not only the overall top builds).
 */
function pruneOrder(
  arts: ArtifactsBySlot,
  numTop: number,
  exclusion: ArtSetExclusion
): ArtifactsBySlot {
  if (!Number.isFinite(numTop)) return arts
  let progress = false
  /**
   * Note:
   * This function assumes that every base (reaffined) stats are monotonically increasing. That is, artifacts
   * with higher stats are better. This remains true as long as the main and substats are in increasing. Set
   * effects that decrease enemy resistance (which is monotonically decreasing) does not violate this assumption
   * as set effects are not handled here.
   */
  // (a shape rule: a piece switched to another set may change the build's shape)
  const allowRainbow = !exclusion.rainbow?.length && !exclusion.twoTwo?.length,
    keys = Object.keys(arts.base)
  const noSwitchIn = new Set(
    Object.entries(exclusion)
      .filter(([_, v]) => v.length)
      .map(([k]) => k) as ArtifactSetKey[]
  )
  const noSwitchOut = new Set(
    Object.entries(exclusion)
      .filter(([_, v]) => v.includes(2) && !v.includes(4))
      .map(([k]) => k) as ArtifactSetKey[]
  )
  const values = objKeyMap(allArtifactSlotKeys, (slot) => {
    const list = arts.values[slot]
    const stats = list.map((art) => keys.map((k) => art.values[k] ?? 0))
    const newList = list.filter((art, a) => {
      let count = 0
      const mine = stats[a]
      return list.every((other, o) => {
        const theirs = stats[o]
        // every stat at least as high (NaN: not), and one of them higher
        let otherBetterEqual = true,
          otherMaybeBetter = false
        for (let k = 0; k < mine.length; k++) {
          if (!(theirs[k] >= mine[k])) {
            otherBetterEqual = false
            break
          }
          if (theirs[k] > mine[k]) otherMaybeBetter = true
        }
        const otherBetter =
          otherBetterEqual && (otherMaybeBetter || other.id > art.id)
        const canSwitch =
          (allowRainbow &&
            !noSwitchIn.has(other.set!) &&
            !noSwitchOut.has(art.set!)) ||
          art.set === other.set
        if (otherBetter && canSwitch) count++
        return count < numTop
      })
    })
    if (newList.length !== list.length) progress = true
    return newList
  })
  return progress ? { base: arts.base, values } : arts
}

/** Remove artifacts that cannot reach `minimum` in any build */
export function pruneArtRange(
  nodes: OptNode[],
  arts: ArtifactsBySlot,
  minimum: number[]
): ArtifactsBySlot {
  // Only evaluate constraints that actually have a finite minimum (skipping e.g. the
  // unconstrained optimization target with minimum = -Infinity avoids evaluating a
  // multi-thousand-node damage tree across every artifact for nothing).
  const activeNodes: OptNode[] = []
  const activeMins: number[] = []
  for (let i = 0; i < nodes.length; i++) {
    const m = minimum[i]
    if (m !== undefined && m > Number.NEGATIVE_INFINITY) {
      activeNodes.push(nodes[i])
      activeMins.push(m)
    }
  }
  if (!activeNodes.length) return arts
  const baseRange = Object.fromEntries(
    Object.entries(arts.base).map(([key, x]) => [key, { min: x, max: x }])
  )
  const wrap = { arts }
  const rangesOf = nodeRangeEvaluator(activeNodes)
  while (true) {
    const artRanges = objKeyMap(allArtifactSlotKeys, (slot) =>
      computeArtRange(wrap.arts.values[slot])
    )
    const otherArtRanges = objKeyMap(allArtifactSlotKeys, (key) =>
      addArtRange(
        Object.entries(artRanges)
          .map((a) => (a[0] === key ? baseRange : a[1]))
          .filter((x) => x)
      )
    )

    let progress = false
    const values = objKeyMap(allArtifactSlotKeys, (slot) => {
      const result = wrap.arts.values[slot].filter((art) => {
        const read = addArtRange([computeArtRange([art]), otherArtRanges[slot]])
        return rangesOf(read).every((range, i) => range.max >= activeMins[i])
      })
      if (result.length !== wrap.arts.values[slot].length) progress = true
      return result
    })
    if (!progress) break
    wrap.arts = { base: wrap.arts.base, values }
  }
  return wrap.arts
}

function pruneNodeRange(nodes: OptNode[], arts: ArtifactsBySlot): OptNode[] {
  const baseRange = Object.fromEntries(
    Object.entries(arts.base).map(([key, x]) => [key, { min: x, max: x }])
  )
  const reads = addArtRange([
    baseRange,
    ...Object.values(arts.values).map((values) => computeArtRange(values)),
  ])
  const nodeRange = computeNodeRange(nodes, reads)

  return mapFormulas(
    nodes,
    (f) => {
      {
        const { min, max } = nodeRange.get(f)!
        if (min === max) return constant(min)
      }
      const { operation } = f
      const operandRanges = f.operands.map((x) => nodeRange.get(x)!)
      switch (operation) {
        case 'threshold': {
          const [value, threshold, pass, fail] = operandRanges
          if (value.min >= threshold.max) return f.operands[2]
          else if (value.max < threshold.min) return f.operands[3]
          if (
            pass.max === pass.min &&
            fail.max === fail.min &&
            pass.min === fail.min &&
            Number.isFinite(pass.min)
          )
            return constant(pass.max)
          break
        }
        case 'min': {
          const newOperands = f.operands.filter((_, i) => {
            const op1 = operandRanges[i]
            return operandRanges.every((op2) => op1.min <= op2.max)
          })
          if (newOperands.length < operandRanges.length)
            return min(...newOperands)
          break
        }
        case 'max': {
          const newOperands = f.operands.filter((_, i) => {
            const op1 = operandRanges[i]
            return operandRanges.every((op2) => op1.max >= op2.min)
          })
          if (newOperands.length < operandRanges.length)
            return max(...newOperands)
          break
        }
      }
      return f
    },
    (f) => f
  )
}

/**
 * Indices of the constraints no build of `arts` meets: the most their value can reach (an upper
 * bound, every slot at its best for each stat) is below their minimum
 */
export function unreachableConstraints(
  constraints: { value: OptNode; min: number }[],
  arts: ArtifactsBySlot
): number[] {
  const ranges = computeNodeRange(
    constraints.map(({ value }) => value),
    computeFullArtRange(arts)
  )
  return constraints.flatMap(({ value, min }, i) =>
    ranges.get(value)!.max < min ? [i] : []
  )
}

export function filterArts(
  arts: ArtifactsBySlot,
  filters: RequestFilter
): ArtifactsBySlot {
  return {
    base: arts.base,
    values: objKeyMap(allArtifactSlotKeys, (slot) => {
      const filter = filters[slot]
      switch (filter.kind) {
        case 'id':
          return arts.values[slot].filter((art) => filter.ids.has(art.id))
        case 'exclude':
          return arts.values[slot].filter((art) => !filter.sets.has(art.set!))
        case 'required':
          return arts.values[slot].filter((art) => filter.sets.has(art.set!))
      }
    }),
  }
}

export function mergeBuilds(
  builds: SolverBuild[][],
  maxNum: number
): SolverBuild[] {
  return builds
    .flat()
    .sort((a, b) => b.value - a.value)
    .slice(0, maxNum)
}

/**
 * Keep the best build per plot bin, using at most `maxCount` bins.
 *
 * Bins are `[k * scale, (k + 1) * scale)` with `scale = minScale * 2^j`. Coarser bins are
 * computed from the finest integer keys by integer division, so every bin at a coarser scale
 * is an exact union of finer bins. This makes merging pre-binned data (one best build per
 * fine bin, as produced by the workers) exact.
 */
export function mergePlot(
  plots: PlotData[],
  minScale = 0.01,
  maxCount = 1500
): PlotData {
  const entries: { key: number; build: SolverBuild }[] = []
  for (const plot of plots)
    for (const build of Object.values(plot)) {
      if (!build) continue
      const key = Math.floor(build.plot! / minScale)
      if (Number.isFinite(key)) entries.push({ key, build })
    }
  let divisor = 1,
    keys = new Set(entries.map(({ key }) => key))
  while (keys.size > maxCount) {
    divisor *= 2
    keys = new Set([...keys].map((key) => Math.floor(key / 2)))
  }
  const scale = minScale * divisor
  const result: PlotData = {}
  for (const { key, build } of entries) {
    const x = Math.floor(key / divisor) * scale
    if (!result[x] || result[x]!.value < build.value) result[x] = build
  }
  return result
}

export function countBuilds(arts: ArtifactsBySlot): number {
  return allArtifactSlotKeys.reduce(
    (_count, slot) => _count * arts.values[slot].length,
    1
  )
}

export type RequestFilter = Record<
  ArtifactSlotKey,
  | { kind: 'required'; sets: Set<ArtifactSetKey> }
  | { kind: 'exclude'; sets: Set<ArtifactSetKey> }
  | { kind: 'id'; ids: Set<string> }
>

export type DynStat = { [key in string]: number }

export type ArtifactBuildData = {
  id: string
  set?: ArtifactSetKey
  values: DynStat
}

export type ArtifactsBySlot = {
  base: DynStat
  values: Record<ArtifactSlotKey, ArtifactBuildData[]>
}

export type PlotData = Partial<Record<number, SolverBuild>>

export interface SolverBuild {
  value: number
  plot?: number
  artifactIds: string[]
}

export type DynMinMax = { [key in string]: MinMax }

export type MinMax = { min: number; max: number }
