import { assertUnreachable, objPathValue } from '@genshin-optimizer/common/util'
import type { Paths } from './layerPaths'
import { addReadPath, layerPaths, valuesSetBy } from './layerPaths'
import { allOperations } from './operations'
import type { OptNode } from './optimization'
import type {
  AnyNode,
  ComputeNode,
  ConstantNode,
  Data,
  NumNode,
  ReadNode,
  StrNode,
  StrPrioNode,
} from './type'
import { constant, customRead } from './utils'

/**
 * Replace nodes with known values with appropriate constants,
 * and remove read nodes where `shouldFold(node)` is `true`
 */
export function constantFold(
  formulas: NumNode[],
  topLevelData: Data,
  shouldFold = (_formula: ReadNode<number | string | undefined>) => false
): OptNode[] {
  return constantFolder(shouldFold)(formulas, topLevelData)
}

/** What the layers of a context set, by the paths' bits: `undefined` where none does */
type Values = readonly (number | undefined)[]
const NOTHING: Values = []

/** A folded node, with the paths it read of those that layers set */
interface Folded extends Paths {
  /** (none yet: it is being folded, and met again it is a cycle) */
  node?: OptNode | StrNode
  /** How many of those paths were known: a read of one met only later is not in it */
  known: number
  /** What the layers it was folded in set */
  values: Values
  /** The same formula folded where they set something else */
  other?: Folded
}

/** Data to fold in: a member's, or that with layers on it */
interface Context {
  data: Data[]
  next: WeakMap<Data, Context>
  folded: WeakMap<AnyNode, Folded>
  /** The context under the layers (itself without any) */
  base: Context
  values: Values
  /** On a base: the contexts with layers on it, by what these set */
  layered: Map<string, Context>
  /** On a base: what was folded in these, to take wherever what it read is set the same */
  shared: WeakMap<AnyNode, Folded>
}
function newContext(data: Data[], under?: Context, values = NOTHING): Context {
  const context = {
    data,
    next: new WeakMap(),
    folded: new WeakMap(),
    values,
    layered: under?.layered ?? new Map(),
    shared: under?.shared ?? new WeakMap(),
  } as unknown as Context
  context.base = under ?? context
  return context
}

/** Whether `test` holds for the bit of every path in `paths` */
function everyPath({ lo, hi }: Paths, test: (bit: number) => boolean) {
  for (let bits = lo; bits; bits &= bits - 1)
    if (!test(31 - Math.clz32(bits & -bits))) return false
  for (let bits = hi; bits; bits &= bits - 1)
    if (!test(63 - Math.clz32(bits & -bits))) return false
  return true
}
/** Whether a formula folded elsewhere is the same in `context`: all it read is set the same */
const holdsIn = (folded: Folded, { values }: Context) =>
  folded.known >= layerPaths.known &&
  everyPath(folded, (bit) => folded.values[bit] === values[bit])
/** Whether other layers may set the same as it read: constants, not a node of one formula's own */
const isCommon = (folded: Folded) =>
  folded.known >= layerPaths.known &&
  everyPath(folded, (bit) => !(folded.values[bit]! < 0))

/**
 * `constantFold` that remembers what it folded: formulas folded later (other calls) reuse the
 * parts already folded in the same data (the same `Data` objects, which must not change
 * meanwhile). For many formulas over one team calculation, folded a few at a time.
 *
 * A formula in a `data` node (an attack's bonus stats, its element) is folded in that data on top
 * of what is around it. Each folded part knows which of the paths such layers set it read: where
 * they are set the same, or not at all, the part is the same. So a member's stats are folded once,
 * not once for each of its attacks.
 */
export function constantFolder(
  shouldFold = (_formula: ReadNode<number | string | undefined>) => false
): (formulas: NumNode[], topLevelData: Data) => OptNode[] {
  const origin = newContext([])
  const layeredIds = new Map<string, number>()
  /** `under` with `layer` on it: one context for all layers that set the same */
  const withLayer = (under: Context, layer: Data) => {
    const set = valuesSetBy(layer)
    const data = [...under.data, layer]
    if (!set) return newContext(data)
    const values = [...under.values]
    for (const [bit, id] of set) {
      const below = values[bit]
      values[bit] = id
      if (below === undefined) continue
      // (a path two layers set reads both, in their order)
      const both = `${below}/${id}`
      values[bit] = layeredIds.get(both) ?? -1e9 - layeredIds.size
      layeredIds.set(both, values[bit])
    }
    const { base } = under
    const key = values.join()
    const same = base.layered.get(key)
    if (same) return same
    const context = newContext(data, base, values)
    base.layered.set(key, context)
    return context
  }
  const contextOn = (under: Context, data: Data) => {
    let context = under.next.get(data)
    if (!context) {
      context = under === origin ? newContext([data]) : withLayer(under, data)
      under.next.set(data, context)
    }
    return context
  }
  /** `formula` as folded before in `context`, or where it is the same */
  const foldedIn = (formula: AnyNode, context: Context) => {
    const own = context.folded.get(formula)
    const { base } = context
    if (own || !base.layered.size) return own
    let other = context === base ? undefined : base.folded.get(formula)
    if (other?.node && holdsIn(other, context)) return other
    other = base.shared.get(formula)
    while (other && !holdsIn(other, context)) other = other.other
    return other
  }

  /** What is being folded, with the paths read so far */
  let current: Folded = { lo: 0, hi: 0, known: 0, values: NOTHING }
  const map = (formula: AnyNode, context: Context): OptNode | StrNode => {
    if (formula.operation === 'const' && !formula.info) return formula
    let folded = foldedIn(formula, context)
    if (!folded) {
      const outer = current
      const { known } = layerPaths
      folded = current = { lo: 0, hi: 0, known, values: context.values }
      context.folded.set(formula, folded)
      folded.node = mapNew(formula, context)
      current = outer
      const { base } = context
      if (context !== base && isCommon(folded)) {
        folded.other = base.shared.get(formula)
        base.shared.set(formula, folded)
      }
    } else if (!folded.node)
      throw new Error('Found cyclical dependency during formula mapping')
    current.lo |= folded.lo
    current.hi |= folded.hi
    if (folded.known < current.known) current.known = folded.known
    return folded.node!
  }
  const fold = (x: NumNode, c: Context) => map(x, c) as OptNode
  const foldStr = (x: StrNode, c: Context) => map(x, c) as StrNode
  const mapNew = (formula: AnyNode, context: Context): OptNode | StrNode => {
    const { operation } = formula
    let result: OptNode | StrNode
    switch (operation) {
      case 'const':
        result = formula
        break
      case 'add':
      case 'mul':
      case 'max':
      case 'min': {
        const f = allOperations[operation]
        const numericOperands: number[] = []
        const formulaOperands: OptNode[] = []
        for (const operand of formula.operands) {
          const folded = fold(operand, context)
          if (folded.operation === 'const') numericOperands.push(folded.value)
          else formulaOperands.push(folded)
        }
        const numericValue = f(numericOperands)

        // Fold degenerate cases. This may incorrectly compute NaN
        // results, which shouldn't appear under expected usage.
        // - zero
        //   - 0 * ... = 0
        // - infinity
        //   - max(infinity, ...) = infinity
        //   - infinity + ... = infinity
        // - (-infinity)
        //   - min(-infinity, ...) - infinity
        //   - (-infinity) + ... = -infinity
        // - NaN
        //   - operation(NaN, ...) = NaN
        if (!Number.isFinite(numericValue)) {
          if (
            operation !== 'mul' &&
            (operation !== 'max' || numericValue > 0) &&
            (operation !== 'min' || numericValue < 0)
          ) {
            result = constant(numericValue)
            break
          }
        } else if (operation === 'mul' && numericValue === 0) {
          result = constant(numericValue)
          break
        }

        if (numericValue !== f([]))
          // Skip vacuous values
          formulaOperands.push(constant(numericValue))
        if (formulaOperands.length <= 1)
          result = formulaOperands[0] ?? constant(f([]))
        else result = { operation, operands: formulaOperands }
        break
      }
      case 'res':
      case 'sum_frac': {
        const operands = formula.operands.map((x) => fold(x, context))
        const f = allOperations[operation]
        if (operands.every((x) => x.operation === 'const'))
          result = constant(
            f(operands.map((x) => (x as ConstantNode<number>).value))
          )
        else result = { ...formula, operands }
        break
      }
      case 'lookup': {
        const { table, operands } = formula
        const index = foldStr(operands[0], context)
        if (index.operation === 'read') {
          const constants = (node: AnyNode | undefined) =>
            node && (map(node, context) as Outcome).value
          result = timesKey(index.path, table, constants, operands[1])
          break
        }
        result = perOutcome(index, ({ value }) => {
          const selected = table[value!] ?? operands[1]
          if (!selected)
            throw new Error(`Unsupported ${operation} node while folding`)
          return map(selected, context)
        })
        break
      }
      case 'prio': {
        // (from the `i`th on: the first that is not undefined)
        const { operands } = formula
        const from = (i: number): OptNode | StrNode =>
          i === operands.length
            ? constant(undefined)
            : perOutcome(foldStr(operands[i], context), (outcome) =>
                outcome.value === undefined ? from(i + 1) : outcome
              )
        result = from(0)
        break
      }
      case 'small': {
        // (the smallest up to the `i`th, then of the rest: once for each it can be)
        const { operands } = formula
        const known = operands.map(
          () => new Map<string | undefined, OptNode | StrNode>()
        )
        const from = (
          i: number,
          smallest: StringConstant
        ): OptNode | StrNode => {
          if (i === operands.length) return smallest
          let rest = known[i].get(smallest.value)
          if (!rest) {
            rest = perOutcome(foldStr(operands[i], context), (outcome) =>
              from(
                i + 1,
                smallest.value === undefined ||
                  (outcome.value !== undefined &&
                    outcome.value < smallest.value)
                  ? (outcome as StringConstant)
                  : smallest
              )
            )
            known[i].set(smallest.value, rest)
          }
          return rest
        }
        result = from(0, constant(undefined) as StringConstant)
        break
      }
      case 'match': {
        const [v1, v2, match, unmatch] = formula.operands.map(
          (x: NumNode | StrNode) => map(x, context)
        )
        result = perOutcome(v1, (a) =>
          perOutcome(v2, (b) => (a.value === b.value ? match : unmatch))
        )
        break
      }
      case 'threshold': {
        const [value, threshold, pass, fail] = formula.operands.map(
          (x) => map(x, context) as OptNode
        )
        result = branch(value, threshold, pass, fail, formula)
        break
      }
      case 'subscript': {
        const { list } = formula
        result = perOutcome(fold(formula.operands[0], context), ({ value }) =>
          constant(list[value as number])
        )
        break
      }
      case 'read': {
        addReadPath(current, formula.path)
        const operands = context.data
          .map((x) => objPathValue(x, formula.path) as NumNode | StrNode)
          .filter((x) => x)

        if (operands.length === 0) {
          if (shouldFold(formula)) {
            const { accu } = formula
            if (accu === undefined || accu === 'small')
              result =
                formula.type === 'string'
                  ? constant(undefined)
                  : constant(Number.NaN)
            else result = constant(allOperations[accu]([]))
          } else result = formula
        } else if (formula.accu === undefined || operands.length === 1)
          result = map(operands[operands.length - 1], context)
        else
          result = map(
            { operation: formula.accu, operands } as ComputeNode | StrPrioNode,
            context
          )
        break
      }
      case 'data': {
        const { reset, data, operands } = formula
        result = map(operands[0], contextOn(reset ? origin : context, data))
        // (in its own data alone: the same whatever is set around it)
        if (reset) {
          current.lo = current.hi = 0
          current.known = Number.POSITIVE_INFINITY
        }
        break
      }
      default:
        assertUnreachable(operation)
    }

    if (result.info) {
      // Destructuring keeps V8 fast hidden classes (avoiding `delete`'s dictionary-mode transition).
      const { info: _, ...clean } = result
      result = clean as OptNode | StrNode
    }
    return result
  }
  return (formulas, topLevelData) => {
    const context = contextOn(origin, topLevelData)
    return formulas.map((formula) => fold(formula, context))
  }
}

type StringConstant = ConstantNode<string | undefined>
type Outcome = ConstantNode<number> | StringConstant

/** A threshold of folded operands, or the branch it takes when that is known */
function branch(
  value: OptNode,
  threshold: OptNode,
  pass: OptNode | StrNode,
  fail: OptNode | StrNode,
  formula?: object
): OptNode | StrNode {
  if (
    pass.operation === 'const' &&
    fail.operation === 'const' &&
    pass.value === fail.value
  )
    return pass
  if (value.operation === 'const' && threshold.operation === 'const')
    return value.value >= threshold.value ? pass : fail
  return {
    ...formula,
    operation: 'threshold',
    operands: [value, threshold, pass, fail],
  } as OptNode
}

/**
 * What each outcome of a folded choice gives (`give`), behind the same branches: a choice that is
 * not decided yet moves out of what depends on it. Branches it shares are looked at once.
 */
function perOutcome(
  choice: OptNode | StrNode,
  give: (outcome: Outcome) => OptNode | StrNode
): OptNode | StrNode {
  if (choice.operation === 'const') return give(choice as Outcome)
  const given = new Map<OptNode | StrNode, OptNode | StrNode>()
  const visit = (node: OptNode | StrNode): OptNode | StrNode => {
    if (node.operation === 'const') return give(node as Outcome)
    let result = given.get(node)
    if (!result) {
      switch (node.operation) {
        case 'threshold': {
          const [value, threshold, pass, fail] = node.operands
          result = branch(
            value as OptNode,
            threshold as OptNode,
            visit(pass),
            visit(fail)
          )
          break
        }
        case 'add':
        case 'mul':
        case 'min':
        case 'max':
        case 'res':
        case 'sum_frac': {
          const operate = allOperations[node.operation]
          result = perOutcomes(node.operands, (values) =>
            give(constant(operate(values)))
          )
          break
        }
        default:
          throw new Error(`Unsupported dynamic operand ${node.operation}`)
      }
      given.set(node, result)
    }
    return result
  }
  return visit(choice)
}

/**
 * A table looked up by a number that is still open (a read): each entry has to be its key times
 * one factor, and what no entry is for 0. So it is that product, whatever the number will be.
 */
function timesKey(
  path: readonly string[],
  table: Record<string, AnyNode>,
  told: (node: AnyNode | undefined) => string | number | undefined,
  otherwise: AnyNode | undefined
): OptNode {
  const values = Object.entries(table).map(
    ([key, node]) => [Number(key), told(node)] as const
  )
  const some = values.find(([key]) => key)
  const factor = some ? Number(some[1]) / some[0] : 0
  if (
    values.some(([key, value]) => key * factor !== value) ||
    told(otherwise) !== 0
  )
    throw new Error(`Not its key times a factor: ${path.join('.')}`)
  const number = customRead(path)
  return factor === 1
    ? number
    : { operation: 'mul', operands: [number, constant(factor)] }
}

/** `perOutcome` of several numbers' choices at once (a talent level is a sum of them) */
function perOutcomes(
  choices: readonly OptNode[],
  give: (outcomes: number[]) => OptNode | StrNode,
  known: number[] = []
): OptNode | StrNode {
  return known.length === choices.length
    ? give(known)
    : perOutcome(choices[known.length], ({ value }) =>
        perOutcomes(choices, give, [...known, value as number])
      )
}
