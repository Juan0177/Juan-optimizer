import { assertUnreachable } from '@genshin-optimizer/common/util'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  allOperations,
  forEachNodes,
  MAX_OPERANDS,
} from '@genshin-optimizer/gi/wr'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
  DynMinMax,
  DynStat,
  MinMax,
} from './common.js'

export function addArtRange(ranges: DynMinMax[]): DynMinMax {
  const result: DynMinMax = {}
  ranges.forEach((range) => {
    Object.entries(range).forEach(([key, value]) => {
      if (result[key]) {
        result[key].min += value.min
        result[key].max += value.max
      } else result[key] = { ...value }
    })
  })
  return result
}

export function computeArtRange(arts: ArtifactBuildData[]): DynMinMax {
  const result: DynMinMax = {}
  if (arts.length) {
    Object.keys(arts[0].values)
      .filter((key) => arts.every((art) => art.values[key]))
      .forEach(
        (key) =>
          (result[key] = { min: arts[0].values[key], max: arts[0].values[key] })
      )
    arts.forEach(({ values }) => {
      for (const [key, value] of Object.entries(values)) {
        // Some artifacts lack `key` (i.e., 0), so the range must include 0
        if (!result[key])
          result[key] = { min: Math.min(0, value), max: Math.max(0, value) }
        else {
          if (result[key].max < value) result[key].max = value
          if (result[key].min > value) result[key].min = value
        }
      }
    })
  }
  return result
}

export function computeFullArtRange(arts: ArtifactsBySlot): DynMinMax {
  const baseRange = Object.fromEntries(
    Object.entries(arts.base).map(([key, x]) => [key, { min: x, max: x }])
  )
  return addArtRange([
    baseRange,
    ...Object.values(arts.values).map((values) => computeArtRange(values)),
  ])
}

export function computeNodeRange(
  nodes: OptNode[],
  reads: DynMinMax
): Map<OptNode, MinMax> {
  const range = new Map<OptNode, MinMax>()

  forEachNodes(
    nodes,
    (_) => {},
    (f) =>
      range.set(
        f,
        nodeRange(
          f,
          f.operands.map((op) => range.get(op)!),
          reads
        )
      )
  )
  return range
}

/**
 * `computeNodeRange` for many `reads` (one per artifact...): the nodes are walked once, then each
 * call only evaluates them in order. Returns the ranges of `nodes` themselves.
 */
export function nodeRangeEvaluator(
  nodes: OptNode[]
): (reads: DynMinMax) => MinMax[] {
  const order: OptNode[] = []
  const index = new Map<OptNode, number>()
  forEachNodes(
    nodes,
    (_) => {},
    (f) => {
      if (index.has(f)) return
      index.set(f, order.length)
      order.push(f)
    }
  )
  // Straight-line code, the same arithmetic as `nodeRange` (each operation as `allOperations`
  // and `computeMinMax` do it, operands in the same order): bit-identical ranges, without a
  // walk, an array or an object per node and artifact
  const consts: number[] = []
  const lines: string[] = []
  const L = (n: OptNode) => `L[${index.get(n)}]`
  const H = (n: OptNode) => `H[${index.get(n)}]`
  order.forEach((f, i) => {
    const ops = f.operands as OptNode[]
    const l = `L[${i}]`,
      h = `H[${i}]`
    const { operation } = f
    switch (operation) {
      case 'read': {
        if (f.path[0] !== 'dyn')
          throw new Error(`Found non-dyn path ${f.path} while computing range`)
        lines.push(
          `r = reads[${JSON.stringify(f.path[1])}]; if (r === undefined || r === null) { ${l} = 0; ${h} = 0 } else { ${l} = r.min; ${h} = r.max }`
        )
        break
      }
      case 'const':
        consts.push(f.value)
        lines.push(`${l} = C[${consts.length - 1}]; ${h} = ${l}`)
        break
      case 'add':
        lines.push(`${l} = 0; ${h} = 0`)
        for (let k = 0; k < ops.length; k += MAX_OPERANDS) {
          const some = ops.slice(k, k + MAX_OPERANDS)
          lines.push(
            `${l} = ${l} + ${some.map(L).join(' + ')}; ${h} = ${h} + ${some.map(H).join(' + ')}`
          )
        }
        break
      case 'min':
      case 'max':
        lines.push(
          `${l} = Math.${operation}(${ops.map(L).join(', ')}); ${h} = Math.${operation}(${ops.map(H).join(', ')})`
        )
        break
      case 'res':
        lines.push(`${l} = RES([${H(ops[0])}]); ${h} = RES([${L(ops[0])}])`)
        break
      case 'mul': {
        // (reduce without a seed: one operand is its own range)
        lines.push(`a = ${L(ops[0])}; b = ${H(ops[0])}`)
        for (const op of ops.slice(1))
          lines.push(
            `p = a * ${L(op)}; q = a * ${H(op)}; s = b * ${L(op)}; t = b * ${H(op)}; a = Math.min(p, q, s, t); b = Math.max(p, q, s, t)`
          )
        lines.push(`${l} = a; ${h} = b`)
        break
      }
      case 'threshold': {
        const [v, t, pass, fail] = ops
        lines.push(
          `if (${L(v)} >= ${H(t)}) { ${l} = ${L(pass)}; ${h} = ${H(pass)} } else if (${H(v)} < ${L(t)}) { ${l} = ${L(fail)}; ${h} = ${H(fail)} } else { ${h} = Math.max(${H(pass)}, ${H(fail)}); ${l} = Math.min(${L(pass)}, ${L(fail)}) }`
        )
        break
      }
      case 'sum_frac': {
        const [x, c] = ops
        lines.push(
          `a = ${L(x)} + ${L(c)}; b = ${H(x)} + ${H(c)}; if (a <= 0 && b >= 0) { if (${L(x)} <= 0 && ${H(x)} >= 0) { ${l} = NaN; ${h} = NaN } else { ${l} = -Infinity; ${h} = Infinity } } else { p = ${L(x)} / a; q = ${L(x)} / b; s = ${H(x)} / a; t = ${H(x)} / b; ${h} = Math.max(p, q, s, t); ${l} = Math.min(p, q, s, t) }`
        )
        break
      }
      default:
        assertUnreachable(operation)
    }
  })
  const roots = nodes.map((node) => index.get(node)!)
  const body = `let r, a, b, p, q, s, t;\n${lines.join('\n')}\nreturn [${roots.map((i) => `{ min: L[${i}], max: H[${i}] }`).join(', ')}]`
  // (compiled like the kernel: from the formula's own nodes)
  const run = new Function('reads', 'L', 'H', 'C', 'RES', body) as (
    reads: DynMinMax,
    L: Float64Array,
    H: Float64Array,
    C: number[],
    RES: (x: number[]) => number
  ) => MinMax[]
  const lo = new Float64Array(order.length),
    hi = new Float64Array(order.length)
  return (reads) => run(reads, lo, hi, consts, allOperations.res)
}

/** The range of node `f`, given its operands' ranges */
export function nodeRange(
  f: OptNode,
  operands: MinMax[],
  reads: DynMinMax
): MinMax {
  const { operation } = f
  let current: MinMax
  switch (operation) {
    case 'read':
      if (f.path[0] !== 'dyn')
        throw new Error(`Found non-dyn path ${f.path} while computing range`)
      current = reads[f.path[1]] ?? { min: 0, max: 0 }
      break
    case 'const':
      current = computeMinMax([f.value])
      break
    case 'add':
    case 'min':
    case 'max':
      current = {
        min: allOperations[operation](operands.map((x) => x.min)),
        max: allOperations[operation](operands.map((x) => x.max)),
      }
      break
    case 'res':
      current = {
        min: allOperations[operation]([operands[0].max]),
        max: allOperations[operation]([operands[0].min]),
      }
      break
    case 'mul':
      current = operands.reduce((accu, current) =>
        computeMinMax([
          accu.min * current.min,
          accu.min * current.max,
          accu.max * current.min,
          accu.max * current.max,
        ])
      )
      break
    case 'threshold':
      if (operands[0].min >= operands[1].max) current = operands[2]
      else if (operands[0].max < operands[1].min) current = operands[3]
      else current = computeMinMax([], [operands[2], operands[3]])
      break
    case 'sum_frac': {
      const [x, c] = operands,
        sum = { min: x.min + c.min, max: x.max + c.max }
      if (sum.min <= 0 && sum.max >= 0)
        current =
          x.min <= 0 && x.max >= 0
            ? { min: Number.NaN, max: Number.NaN }
            : {
                min: Number.NEGATIVE_INFINITY,
                max: Number.POSITIVE_INFINITY,
              }
      else
        current = computeMinMax([
          x.min / sum.min,
          x.min / sum.max,
          x.max / sum.min,
          x.max / sum.max,
        ])
      break
    }
    default:
      assertUnreachable(operation)
  }
  return current
}

/**
 * The values of affine `nodes` (reads, constants, sums and products) for one artifact's stats,
 * exactly as `constantFold` computes them (the same operations, in the same order); a missing
 * stat counts as its read's empty accumulation (0 for a sum). The nodes are walked once.
 */
export function affineEvaluator(nodes: OptNode[]): (stat: DynStat) => number[] {
  const order: OptNode[] = []
  const index = new Map<OptNode, number>()
  forEachNodes(
    nodes,
    (_) => {},
    (f) => {
      if (index.has(f)) return
      index.set(f, order.length)
      order.push(f)
    }
  )
  const operands = order.map((f) => f.operands.map((op) => index.get(op)!))
  const roots = nodes.map((node) => index.get(node)!)
  return (stat) => {
    const values: number[] = new Array(order.length)
    for (let i = 0; i < order.length; i++) {
      const f = order[i]
      switch (f.operation) {
        case 'const':
          values[i] = f.value
          break
        case 'read': {
          const key = f.path[1]
          // biome-ignore lint/suspicious/noPrototypeBuiltins: `Object.hasOwn` is not in this lib target
          const own = Object.prototype.hasOwnProperty.call(stat, key)
          values[i] =
            f.path[0] === 'dyn' && own
              ? stat[key]
              : f.accu === undefined
                ? Number.NaN
                : allOperations[f.accu]([])
          break
        }
        case 'add':
        case 'mul':
          values[i] = allOperations[f.operation](
            operands[i].map((j) => values[j])
          )
          break
        default:
          throw new Error(`Unexpected ${f.operation} node in an affine one`)
      }
    }
    return roots.map((i) => values[i])
  }
}

function computeMinMax(
  values: readonly number[],
  minMaxes: readonly MinMax[] = []
): MinMax {
  const max = Math.max(...values, ...minMaxes.map((x) => x.max))
  const min = Math.min(...values, ...minMaxes.map((x) => x.min))
  return { min, max }
}
