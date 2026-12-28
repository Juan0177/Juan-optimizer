import { assertUnreachable } from '@genshin-optimizer/common/util'
import { constantFold } from './constantFold'
import { forEachNodes, mapFormulas } from './internal'
import { allCommutativeMonoidOperations } from './operations'
import type {
  ComputeNode,
  ConstantNode,
  Data,
  NumNode,
  Operation,
  ReadNode,
  StrNode,
  ThresholdNode,
} from './type'
import { constant } from './utils'

export { constantFold, constantFolder } from './constantFold'
export { allOperations } from './operations'

export type OptNode =
  | ComputeNode<OptNode, OptNode>
  | ThresholdNode<OptNode, OptNode, OptNode>
  | ReadNode<number>
  | ConstantNode<number>

const commutativeMonoidOperationSet = new Set(
  Object.keys(allCommutativeMonoidOperations) as NumNode['operation'][]
)

export function optimize(
  formulas: NumNode[],
  topLevelData: Data,
  shouldFold = (_formula: ReadNode<number | string | undefined>) => false
): OptNode[] {
  let opts = constantFold(formulas, topLevelData, shouldFold)
  opts = flatten(opts)
  opts = constantFold(opts, {})
  return deduplicate(opts)
}

/**
 * Compile an array of `formulas` into a JS `Function`
 *
 * @param formulas
 * @param initial base stats for the formula
 * @param binding
 * @param slotCount the number of slots in the build (usually 5)
 * @returns
 */
export function precompute<C extends number>(
  formulas: OptNode[],
  initial: Record<string, number>, //DynStat,
  binding: (readNode: ReadNode<number>) => string,
  slotCount: C
): (
  _: readonly {
    readonly values: Readonly<Record<string, number> /*DynStat */>
  }[] & {
    length: C
  }
) => number[] {
  return new (Function as any)(
    'b',
    precomputeSource(formulas, initial, binding, slotCount)
  )
}

/**
 * The formulas with their identical parts shared: the same constant, the same read, the same
 * operation on the same operands in the same order. For formulas `optimize`d apart (whose
 * `deduplicate` only sees its own batch). Operands are never reordered, so every value is bit
 * for bit what it was; only the work to compute them shrinks.
 */
export function mergeIdentical(formulas: OptNode[]): OptNode[] {
  type Kept = { node: OptNode; id: number }
  const kept = new Map<OptNode, Kept>()
  const constants = new Map<number, Kept>()
  const reads = new Map<string, Kept>()
  const operations = new Map<number, Kept[]>()
  let negativeZero: Kept | undefined
  let count = 0
  const added = (node: OptNode): Kept => ({ node, id: count++ })
  const keep = (f: OptNode): Kept => {
    let found = kept.get(f)
    if (found) return found
    switch (f.operation) {
      case 'const':
        // (a `Map` takes -0 for 0)
        if (Object.is(f.value, -0)) found = negativeZero ??= added(f)
        else {
          found = constants.get(f.value)
          if (!found) constants.set(f.value, (found = added(f)))
        }
        break
      case 'read': {
        const key = JSON.stringify(f.path)
        found = reads.get(key)
        if (!found) reads.set(key, (found = added(f)))
        break
      }
      default: {
        const { operation } = f
        const operands = (f.operands as readonly OptNode[]).map(keep)
        // by a number from the operation and its operands: the few that share one are compared
        let hash = operation.charCodeAt(0) * 31 + operation.charCodeAt(1)
        for (const { id } of operands) {
          hash = Math.imul(hash ^ id, 0x9e3779b1)
          hash ^= hash >>> 15
        }
        let same = operations.get(hash)
        if (!same) operations.set(hash, (same = []))
        found = same.find(
          ({ node }) =>
            node.operation === operation &&
            node.operands.length === operands.length &&
            operands.every((o, i) => o.node === node.operands[i])
        )
        if (!found) {
          found = added(
            operands.some((o, i) => o.node !== f.operands[i])
              ? ({ ...f, operands: operands.map((o) => o.node) } as OptNode)
              : f
          )
          same.push(found)
        }
      }
    }
    kept.set(f, found)
    return found
  }
  return formulas.map((f) => keep(f).node)
}

/** A number as program text; anything else is refused, as it would run as code */
export function numberText(value: number): string {
  if (typeof value !== 'number')
    throw new TypeError(
      `A formula has ${typeof value} data where a number goes`
    )
  return `${value}`
}

/**
 * The most operands in one generated sum or product: Safari reads `a+b+c…` as nested pairs and
 * gives up with "Out of memory" at 1,000 to 2,000 of them in a worker
 */
export const MAX_OPERANDS = 200

/**
 * The body of the function `precompute` makes (its argument is `b`), as text: to compile the
 * same function in another thread (`new Function('b', source)`)
 */
export function precomputeSource(
  formulas: OptNode[],
  initial: Record<string, number>,
  binding: (readNode: ReadNode<number>) => string,
  slotCount: number
): string {
  // res copied from the code above
  let body = `
"use strict";
function res(res) {
  if (res < 0) return 1 - res / 2
  else if (res >= 0.75) return 1 / (res * 4 + 1)
  return 1 - res
}
const x0=0` // making sure `const` has at least one entry

  let i = 1
  const names = new Map<NumNode | StrNode, string>()
  forEachNodes(
    formulas,
    (_) => {
      /* */
    },
    (f) => {
      const { operation, operands } = f,
        operandNames = operands.map((x: OptNode) => names.get(x)!)
      if (operation === 'add' || operation === 'mul')
        // (from the left, as the whole would be: the same value, bit for bit)
        while (operandNames.length > MAX_OPERANDS) {
          const part = `x${i++}`
          const first = operandNames.splice(0, MAX_OPERANDS, part)
          body += `,${part}=${first.join(operation === 'add' ? '+' : '*')}\n`
        }
      const name = `x${i++}`
      names.set(f, name)
      switch (operation) {
        case 'read': {
          const key = binding(f)
          let arr = slotCount
            ? new Array(slotCount)
                .fill(null)
                .map((_, i) => `(b[${i}].values[${JSON.stringify(key)}] ?? 0)`)
            : ['0']
          if (initial[key] && initial[key] !== 0) {
            arr = [numberText(initial[key]), ...arr]
          }
          body += `,${name}=${arr.join('+')}\n`
          break
        }
        case 'const':
          names.set(f, `(${numberText(f.value)})`)
          break
        case 'add':
        case 'mul':
          body += `,${name}=${operandNames.join(
            operation === 'add' ? '+' : '*'
          )}\n`
          break
        case 'min':
        case 'max':
          body += `,${name}=Math.${operation}(${operandNames})\n`
          break
        case 'threshold': {
          const [value, threshold, pass, fail] = operandNames
          body += `,${name}=(${value}>=${threshold})?${pass}:${fail}\n`
          break
        }
        case 'res':
          body += `,${name}=res(${operandNames[0]})\n`
          break
        case 'sum_frac':
          body += `,${name}=${operandNames[0]}/(${operandNames[0]}+${operandNames[1]})\n`
          break

        default:
          assertUnreachable(operation)
      }
    }
  )
  body += `;\nreturn [${formulas.map((f) => names.get(f)!)}]`
  return body
}

function flatten(formulas: OptNode[]): OptNode[] {
  return mapFormulas(
    formulas,
    (f) => f,
    (_formula) => {
      let result = _formula
      if (commutativeMonoidOperationSet.has(_formula.operation as Operation)) {
        const formula = _formula as ComputeNode<OptNode>
        const { operation } = formula

        let flattened = false
        const operands = formula.operands.flatMap((dep) =>
          dep.operation === operation
            ? ((flattened = true), dep.operands)
            : [dep]
        )
        result = flattened ? { ...formula, operands } : formula
      }

      return result
    }
  )
}

function arrayCompare<T>(
  a: readonly T[],
  b: readonly T[],
  cmp: (a: T, b: T) => number
): number {
  if (a.length !== b.length) return a.length - b.length
  for (let i = 0; i < a.length; i++) {
    const cc = cmp(a[i], b[i])
    if (cc !== 0) return cc
  }
  return 0
}
/**
 * Converts `formulas` to a unique normal form via sorting. Commutative operations are
 * also sorted to enforce unique operand ordering. As a consequence, duplicated nodes
 * become easy to find, so we combine identical nodes into the same reference. The
 * sort follows the below fields sequentially:
 *  ```
 *    node height  - height of subtree; distance to furthest leaf.
 *    node type    - Ordering is [const, read, add, mul, min, max, sum_frac, threshold, res]
 *    When types are same:
 *      const:             n.value
 *      read:              alphabetical on path
 *      add/mul/min/max:   sort the operands, then compare sequentially
 *      frac/thresh/res:   compare operands sequentially
 *  ```
 *
 * Sorting is efficient because sorting by ascending height first lets us memoize the
 * ordering of all the children and find a bijection with the natual numbers.
 */
function deduplicate(formulas: OptNode[]): OptNode[] {
  const nodeHeightMap = new Map<OptNode, number>()
  const layers = [[]] as OptNode[][]
  forEachNodes(
    formulas,
    (_) => {},
    (n) => {
      switch (n.operation) {
        case 'const':
        case 'read':
          layers[0].push(n)
          nodeHeightMap.set(n, 0)
          break
        default: {
          const h =
            Math.max(...n.operands.map((op) => nodeHeightMap.get(op)!)) + 1
          if (layers.length <= h) layers.push([])
          layers[h].push(n)
          nodeHeightMap.set(n, h)
          break
        }
      }
    }
  )

  // (`localeCompare`'s own comparison, without a collator per call)
  const { compare } = new Intl.Collator()
  /** A node's operands as sort indices (sorted for commutative operations), once per node */
  const operandKeys = new Map<OptNode, number[]>()
  const keysOf = (n: OptNode, sorted: boolean) => {
    let keys = operandKeys.get(n)
    if (!keys) {
      keys = n.operands.map((op) => nodeSortMap.get(op)!)
      if (sorted) keys.sort((a, b) => a - b)
      operandKeys.set(n, keys)
    }
    return keys
  }
  function cmpNode(n1: OptNode, n2: OptNode): number {
    const h1 = nodeHeightMap.get(n1)!,
      h2 = nodeHeightMap.get(n2)!
    if (h1 !== h2) return h1 - h2
    const op1 = n1.operation,
      op2 = n2.operation
    if (op1 !== op2) return compare(op1, op2)

    switch (op1) {
      case 'const':
        if (op1 !== op2) throw Error('ily jslint')
        return n1.value - n2.value
      case 'read':
        if (op1 !== op2) throw Error('ily jslint')
        return arrayCompare(n1.path, n2.path, compare)
      case 'res':
      case 'threshold':
      case 'sum_frac': {
        if (op1 !== op2) throw Error('ily jslint')
        return arrayCompare(
          keysOf(n1, false),
          keysOf(n2, false),
          (n1, n2) => n1 - n2
        )
      }
      case 'add':
      case 'mul':
      case 'min':
      case 'max': {
        if (op1 !== op2) throw Error('ily jslint')
        return arrayCompare(
          keysOf(n1, true),
          keysOf(n2, true),
          (n1, n2) => n1 - n2
        )
      }
    }
  }

  let ix = 0
  const nodeSortMap = new Map<OptNode, number>()
  const sortedNodes = [] as OptNode[]
  layers.forEach((layer) => {
    layer.sort(cmpNode)
    sortedNodes.push(layer[0])
    nodeSortMap.set(layer[0], ix++)
    for (let i = 1; i < layer.length; i++) {
      if (cmpNode(layer[i - 1], layer[i]) === 0)
        nodeSortMap.set(layer[i], nodeSortMap.get(layer[i - 1])!)
      else {
        sortedNodes.push(layer[i])
        nodeSortMap.set(layer[i], ix++)
      }
    }
  })

  sortedNodes.forEach((n, i) => {
    switch (n.operation) {
      case 'add':
      case 'mul':
      case 'min':
      case 'max':
        sortedNodes[i] = {
          ...n,
          operands: [...n.operands].sort(
            (a, b) => nodeSortMap.get(a)! - nodeSortMap.get(b)!
          ),
        }
    }
  })

  return mapFormulas(
    formulas,
    (f) => sortedNodes[nodeSortMap.get(f)!],
    (_) => _
  )
}

/**
 * `formulas` with the reads `value` knows (it gives a number for them) replaced by their values,
 * and each threshold they decide by the branch taken (the other is not visited). `holds`
 * remembers which nodes hold such reads, for formulas given again (the same nodes, in other
 * calls with other values): the parts without any are returned as they are.
 */
export function assignReads(
  formulas: OptNode[],
  value: (read: ReadNode<number>) => number | undefined,
  holds: WeakMap<OptNode, boolean>
): OptNode[] {
  const has = (n: OptNode): boolean => {
    let h = holds.get(n)
    if (h === undefined) {
      h =
        n.operation === 'read'
          ? value(n) !== undefined
          : n.operation !== 'const' && n.operands.some(has)
      holds.set(n, h)
    }
    return h
  }
  const done = new Map<OptNode, OptNode>()
  const map = (n: OptNode): OptNode => {
    if (!has(n)) return n
    let r = done.get(n)
    if (r) return r
    if (n.operation === 'read') r = constant(value(n)!)
    else if (n.operation === 'threshold') {
      const v = map(n.operands[0])
      const t = map(n.operands[1])
      r =
        v.operation === 'const' && t.operation === 'const'
          ? map(v.value >= t.value ? n.operands[2] : n.operands[3])
          : {
              ...n,
              operands: [v, t, map(n.operands[2]), map(n.operands[3])],
            }
    } else r = { ...n, operands: n.operands.map(map) } as OptNode
    done.set(n, r)
    return r
  }
  return formulas.map(map)
}

/**
 * `optimize` for formulas already folded in their data (by a `constantFolder`), with `values`
 * for reads left open in them (at their paths)
 */
export function optimizeFolded(
  formulas: OptNode[],
  values: Data = {},
  /** Also give equal parts one node and one operand order (`deduplicate`) */
  canonical = true
): OptNode[] {
  let opts = constantFold(formulas as NumNode[], values)
  opts = flatten(opts)
  opts = constantFold(opts as NumNode[], {})
  return canonical ? deduplicate(opts) : opts
}

export const testing = {
  constantFold,
  flatten,
  deduplicate,
}
