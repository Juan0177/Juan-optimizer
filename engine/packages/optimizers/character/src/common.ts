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
  forEachNodes,
  mapFormulas,
  max,
  min,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { statDirections } from './dominance.js'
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
      const newArts = pruneOrder(nodes, arts, numTop, exclusion)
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

type AffineForm = { offset: number; coeffs: Map<string, number> }

function isDynRead(node: OptNode, key: string) {
  return (
    node.operation === 'read' && node.path[0] === 'dyn' && node.path[1] === key
  )
}

function isReadPlusConst(node: OptNode, key: string, offset: number) {
  if (node.operation !== 'add' || node.operands.length !== 2) return false
  const [a, b] = node.operands
  return (
    (a.operation === 'const' && a.value === offset && isDynRead(b, key)) ||
    (b.operation === 'const' && b.value === offset && isDynRead(a, key))
  )
}

function decomposeAffine(nodes: readonly OptNode[]) {
  const memo = new Map<OptNode, AffineForm | undefined>()
  const parse = (node: OptNode): AffineForm | undefined => {
    if (memo.has(node)) return memo.get(node)
    let out: AffineForm | undefined
    switch (node.operation) {
      case 'const':
        if (Number.isFinite(node.value))
          out = { offset: node.value, coeffs: new Map() }
        break
      case 'read':
        if (node.path[0] === 'dyn')
          out = { offset: 0, coeffs: new Map([[node.path[1], 1]]) }
        break
      case 'add': {
        let offset = 0
        const coeffs = new Map<string, number>()
        let ok = true
        for (const op of node.operands) {
          const part = parse(op)
          if (!part) {
            ok = false
            break
          }
          offset += part.offset
          for (const [k, w] of part.coeffs) {
            const next = (coeffs.get(k) ?? 0) + w
            if (!Number.isFinite(next)) {
              ok = false
              break
            }
            if (next === 0) coeffs.delete(k)
            else coeffs.set(k, next)
          }
          if (!ok) break
        }
        if (ok && Number.isFinite(offset)) out = { offset, coeffs }
        break
      }
      case 'mul': {
        let scale = 1
        let linear: AffineForm | undefined
        let ok = true
        for (const op of node.operands) {
          if (op.operation === 'const') {
            if (!Number.isFinite(op.value)) {
              ok = false
              break
            }
            scale *= op.value
          } else if (linear) {
            ok = false
            break
          } else {
            linear = parse(op)
            if (!linear) {
              ok = false
              break
            }
          }
        }
        if (ok && Number.isFinite(scale)) {
          if (!linear || scale === 0) {
            const offset = linear ? linear.offset * scale : scale
            if (Number.isFinite(offset)) out = { offset, coeffs: new Map() }
          } else {
            const coeffs = new Map<string, number>()
            for (const [k, w] of linear.coeffs) {
              const next = w * scale
              if (!Number.isFinite(next)) {
                ok = false
                break
              }
              if (next !== 0) coeffs.set(k, next)
            }
            const offset = linear.offset * scale
            if (ok && Number.isFinite(offset)) out = { offset, coeffs }
          }
        }
        break
      }
    }
    memo.set(node, out)
    return out
  }
  return new Map(nodes.map((node) => [node, parse(node)]))
}

function reaffine(
  nodes: OptNode[],
  arts: ArtifactsBySlot,
  forceRename = false
): { nodes: OptNode[]; arts: ArtifactsBySlot } {
  const originalNodes = nodes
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
  const forms = decomposeAffine(affine)
  type Entry = {
    node: OptNode
    offset: number
    entries: [string, number][]
  }
  const groups = new Map<string, Entry[]>()
  const singletons: OptNode[] = []
  const affineMap = new Map<OptNode, OptNode>()
  const keyDefs: [string, OptNode][] = []

  for (const node of affine) {
    const form = forms.get(node)
    if (!form) {
      singletons.push(node)
      continue
    }
    if (form.coeffs.size === 0) {
      affineMap.set(node, constant(form.offset))
      continue
    }
    const entries = [...form.coeffs.entries()].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    )
    const sig = entries
      .map(([k, w]) => `${k.length}:${k}=${Object.is(w, -0) ? 0 : w}`)
      .join(',')
    const group = groups.get(sig)
    if (group) group.push({ node, offset: form.offset, entries })
    else groups.set(sig, [{ node, offset: form.offset, entries }])
  }

  for (const node of singletons) {
    const keyNode =
      !forceRename && node.operation === 'read' && node.path[0] === 'dyn'
        ? node
        : dynRead(nextDynKey())
    affineMap.set(node, keyNode)
    keyDefs.push([keyNode.path[1], node])
  }

  // Share one dyn key across affine expressions with the same linear weights so multi-part
  // rotations with differing constant offsets (e.g. critRate_ + c) do not multiply solver keys.
  for (const group of groups.values()) {
    const first = group[0]
    if (group.length === 1) {
      const { node } = first
      const keyNode =
        !forceRename && node.operation === 'read' && node.path[0] === 'dyn'
          ? node
          : dynRead(nextDynKey())
      affineMap.set(node, keyNode)
      keyDefs.push([keyNode.path[1], node])
      continue
    }
    const { entries } = first
    const sameOffset = group.every(({ offset }) => offset === first.offset)
    if (sameOffset) {
      const existing = !forceRename
        ? group.find(
            (entry) =>
              entry.node.operation === 'read' && entry.node.path[0] === 'dyn'
          )
        : undefined
      const keyNode =
        existing?.node.operation === 'read'
          ? existing.node
          : dynRead(nextDynKey())
      for (const { node } of group) affineMap.set(node, keyNode)
      keyDefs.push([keyNode.path[1], existing?.node ?? first.node])
      continue
    }
    const reuseRead =
      !forceRename && entries.length === 1 && entries[0][1] === 1
    const keyNode = reuseRead ? dynRead(entries[0][0]) : dynRead(nextDynKey())
    const key = keyNode.path[1]
    const linearNode = reuseRead
      ? keyNode
      : entries.length === 1
        ? prod(entries[0][1], dynRead(entries[0][0]))
        : sum(
            ...entries.map(([k, w]) =>
              w === 1 ? dynRead(k) : prod(w, dynRead(k))
            )
          )
    keyDefs.push([key, linearNode])
    for (const { node, offset } of group) {
      if (offset === 0) {
        affineMap.set(node, isDynRead(node, key) ? node : keyNode)
      } else if (isReadPlusConst(node, key, offset)) {
        affineMap.set(node, node)
      } else {
        affineMap.set(node, sum(constant(offset), keyNode))
      }
    }
  }

  const unchanged =
    nodes.length === originalNodes.length &&
    nodes.every((n, i) => n === originalNodes[i]) &&
    [...affineMap].every(([from, to]) => from === to) &&
    Object.keys(arts.base).length === keyDefs.length &&
    keyDefs.every(([key, def]) => isDynRead(def, key))
  if (unchanged) return { nodes: originalNodes, arts }

  nodes = mapFormulas(
    nodes,
    (f) => affineMap.get(f) ?? f,
    (f) => f
  )

  const affineValues = affineEvaluator(keyDefs.map(([, def]) => def))
  const affineKeys = keyDefs.map(([key]) => key)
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
  nodes: OptNode[],
  arts: ArtifactsBySlot,
  numTop: number,
  exclusion: ArtSetExclusion
): ArtifactsBySlot {
  if (!Number.isFinite(numTop)) return arts
  let progress = false
  const columns = statDirections(nodes, arts)
  // (a shape rule: a piece switched to another set may change the build's shape)
  const allowRainbow = !exclusion.rainbow?.length && !exclusion.twoTwo?.length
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
    const stats = list.map((art) =>
      columns.map(([k, sign]) => sign * (art.values[k] ?? 0))
    )
    const newList = list.filter((art, a) => {
      let count = 0
      const mine = stats[a]
      return list.every((other, o) => {
        if (o === a) return true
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
        if (!otherBetterEqual || (!otherMaybeBetter && other.id <= art.id))
          return true
        const canSwitch =
          (allowRainbow &&
            !noSwitchIn.has(other.set!) &&
            !noSwitchOut.has(art.set!)) ||
          art.set === other.set
        if (canSwitch) count++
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
  const activeKeys = new Set<string>()
  forEachNodes(activeNodes, (node) => {
    if (node.operation === 'read') activeKeys.add(node.path[1])
  })
  const keys = [...activeKeys]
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
      // Only the active formulas' columns vary between pieces. Reuse the range objects.
      const rest = keys.map(
        (k) => otherArtRanges[slot][k] ?? { min: 0, max: 0 }
      )
      const ranges = keys.map(() => ({ min: 0, max: 0 }))
      const read = Object.fromEntries(keys.map((k, i) => [k, ranges[i]]))
      const result = wrap.arts.values[slot].filter((art) => {
        for (let j = 0; j < keys.length; j++) {
          const v = art.values[keys[j]] ?? 0
          ranges[j].min = v + rest[j].min
          ranges[j].max = v + rest[j].max
        }
        return rangesOf(read).every((range, i) => !(range.max < activeMins[i]))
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
