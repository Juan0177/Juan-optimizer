import type { AnyNode, Base, NodeData, NumNode, StrNode } from './type'
import { constant } from './utils'

export function deepNodeClone<
  T extends NodeData<NumNode | StrNode | undefined>,
>(data: T): T {
  const map = new Map()
  function internal(orig: any) {
    if (typeof orig !== 'object') return orig
    const old = map.get(orig)
    if (old) return old

    const cache: any = Array.isArray(orig)
      ? orig.map((val) => internal(val))
      : Object.fromEntries(
          Object.entries(orig).map(([key, val]) => [
            key,
            key === 'info' ? val : internal(val),
          ])
        )
    map.set(orig, cache)
    return cache
  }
  return internal(data)
}

export function forEachNodes<T extends Base<T> = AnyNode>(
  formulas: T[],
  topDown: (formula: T) => void,
  bottomUp: (formula: T) => void = () => {}
): void {
  const visiting = new Set<T>(),
    visited = new Set<T>()

  function traverse(formula: T) {
    if (visited.has(formula)) return

    if (visiting.has(formula)) {
      console.error('Found cyclical dependency during formula traversal')
      return
    }
    visiting.add(formula)

    topDown(formula)

    formula.operands.forEach(traverse)

    bottomUp(formula)

    visiting.delete(formula)
    visited.add(formula)
  }

  formulas.forEach(traverse)
}

export function mapFormulas<
  Input extends Base<Input> = AnyNode,
  Interim extends Base<Interim> = Input,
  Output extends Base<Output> = Interim,
>(
  formulas: Input[],
  topDownMap: (formula: Input | Interim) => Interim,
  bottomUpMap: (current: Interim | Output, orig: Input | Interim) => Output
): Output[] {
  const visiting = new Set<Input | Interim>()
  const topDownMapped = new Map<Input | Interim, Output>()
  const bottomUpMapped = new Map<Interim, Output>()

  function check(formula: Input | Interim): Output {
    let topDown: Interim | Output | undefined = topDownMapped.get(formula)
    if (topDown) return topDown
    topDown = topDownMap(formula)

    let bottomUp = bottomUpMapped.get(topDown)
    if (bottomUp) return bottomUp

    if (visiting.has(topDown)) {
      console.error('Found cyclical dependency during formula mapping')
      return constant(Number.NaN) as any
    }
    visiting.add(topDown)

    bottomUp = bottomUpMap(traverse(topDown), formula)

    visiting.delete(topDown)

    topDownMapped.set(formula, bottomUp)
    bottomUpMapped.set(topDown, bottomUp)
    return bottomUp
  }

  function traverse(formula: Interim): Interim | Output {
    const operands = formula.operands.map(check)
    return arrayEqual<Interim | Output>(operands, formula.operands)
      ? formula
      : { ...formula, operands }
  }

  const result = formulas.map(check)
  return arrayEqual<Input | Output>(result, formulas)
    ? (formulas as any)
    : result
}

export function customMapFormula<Context, Output, Input extends Base<Input>>(
  formulas: Input[],
  context: Context,
  map: (
    formula: Input,
    context: Context,
    map: (node: Input, context: Context) => Output
  ) => Output
): Output[] {
  const mapper = customMapper(map)
  return formulas.map((formula) => mapper(formula, context))
}

/**
 * `customMapFormula`'s mapping as a function that remembers what it mapped: a node mapped again
 * in the same context (in a later call) is not computed again
 */
export function customMapper<Context, Output, Input extends Base<Input>>(
  map: (
    formula: Input,
    context: Context,
    map: (node: Input, context: Context) => Output
  ) => Output
): (formula: Input, context: Context) => Output {
  // (a formula being mapped is marked in its context's mapping: met again, it is a cycle)
  const visiting = {} as Output
  // Both context and node tables are WeakMaps so ephemeral per-attack Data layers and wrapper
  // nodes never pin dead context subtrees in shared folders.
  const objectMapping = new WeakMap<object, WeakMap<Input, Output>>()
  let primitiveMapping: Map<Context, WeakMap<Input, Output>> | undefined
  // (the recursion stays in one context: its mapping is kept at hand)
  let lastContext: Context | undefined
  let lastMapping: WeakMap<Input, Output> | undefined
  function internalMap(formula: Input, context: Context): Output {
    let mapping: WeakMap<Input, Output> | undefined
    if (lastMapping && context === lastContext) {
      mapping = lastMapping
    } else if (typeof context === 'object' && context !== null) {
      mapping = objectMapping.get(context)
      if (!mapping) objectMapping.set(context, (mapping = new WeakMap()))
    } else {
      primitiveMapping ??= new Map()
      mapping = primitiveMapping.get(context)
      if (!mapping) primitiveMapping.set(context, (mapping = new WeakMap()))
    }
    lastContext = context
    lastMapping = mapping

    const old = mapping.get(formula)
    if (old === visiting)
      throw new Error('Found cyclical dependency during formula mapping')
    if (old) return old

    mapping.set(formula, visiting)
    const newFormula = map(formula, context, internalMap)
    mapping.set(formula, newFormula)

    return newFormula
  }
  return internalMap
}

function arrayEqual<T>(
  a: readonly T[] | undefined,
  b: readonly T[] | undefined
): boolean {
  if (a === undefined) return b === undefined
  if (b === undefined) return false

  return a.length === b.length && a.every((value, i) => value === b[i])
}
