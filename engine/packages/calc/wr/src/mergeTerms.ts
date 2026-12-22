import type { OptNode } from './optimization'
import { allOperations } from './optimization'
import type { ConstantNode } from './type'

type Term = { scale: number; factors: OptNode[] }
type Terms = Map<string, Term>

const isConst = (n: OptNode): n is ConstantNode<number> =>
  n.operation === 'const'

/** The operations one evaluation of `formulas` takes */
function operationCount(formulas: readonly OptNode[]): number {
  const seen = new Set<OptNode>()
  let count = 0
  const visit = (n: OptNode) => {
    if (seen.has(n)) return
    seen.add(n)
    switch (n.operation) {
      case 'const':
      case 'read':
        return
      case 'add':
      case 'mul':
      case 'min':
      case 'max':
        count += n.operands.length - 1
        break
      default:
        count++
    }
    n.operands.forEach(visit)
  }
  formulas.forEach(visit)
  return count
}

/**
 * The same formulas in fewer operations: equal products are added up once (a rotation's hits
 * mostly differ by a constant), then the factors they share are taken out. Values can differ from
 * the given formulas' in the last bits, as sums are taken in another order.
 */
export function mergeTerms(formulas: readonly OptNode[]): OptNode[] {
  let best = [...formulas]
  let fewest = operationCount(best)
  // Writing shared sums out finds more equal products, or repeats the sums: neither is always best
  for (const keepShared of [true, false]) {
    const merged = mergeWith(formulas, keepShared)
    const count = operationCount(merged)
    if (count <= fewest) {
      best = merged
      fewest = count
    }
  }
  return best
}

/** `keepShared`: a sum used in several places stays one value instead of being written out */
function mergeWith(
  formulas: readonly OptNode[],
  keepShared: boolean
): OptNode[] {
  const ids = new Map<OptNode, number>()
  const byKey = new Map<string, OptNode>()
  const intern = (key: string, make: () => OptNode): OptNode => {
    let node = byKey.get(key)
    if (!node) {
      node = make()
      byKey.set(key, node)
      ids.set(node, ids.size)
    }
    return node
  }
  const idOf = (n: OptNode) => ids.get(n)!
  const constantOf = (value: number) =>
    intern(`c${value === 0 ? 0 : value}`, () => ({
      operation: 'const',
      operands: [],
      type: 'number',
      value,
    }))
  const compute = (
    operation: Exclude<OptNode['operation'], 'const' | 'read'>,
    operands: OptNode[]
  ): OptNode => {
    if (operands.every(isConst))
      return constantOf(allOperations[operation](operands.map((o) => o.value)))
    return intern(
      `${operation}(${operands.map(idOf).join()})`,
      () => ({ operation, operands }) as unknown as OptNode
    )
  }

  const uses = new Map<OptNode, number>()
  if (keepShared) {
    const visit = (n: OptNode) => {
      for (const o of n.operands as readonly OptNode[]) {
        const seen = uses.get(o)
        uses.set(o, (seen ?? 0) + 1)
        if (seen === undefined) visit(o)
      }
    }
    formulas.forEach(visit)
  }

  const add = (terms: Terms, scale: number, factors: OptNode[]) => {
    if (scale === 0) return
    const sorted =
      factors.length > 1
        ? [...factors].sort((a, b) => idOf(a) - idOf(b))
        : factors
    const key = sorted.map(idOf).join()
    const known = terms.get(key)
    if (known) known.scale += scale
    else terms.set(key, { scale, factors: sorted })
  }
  const addScaled = (terms: Terms, scale: number, n: OptNode) => {
    for (const t of partsOf(n).values()) add(terms, t.scale * scale, t.factors)
  }
  const expanded = new Map<OptNode, Terms>()
  const kept = new Map<OptNode, Terms>()
  /** `n`'s terms as a part of a sum: a shared sum as one */
  const partsOf = (n: OptNode): Terms => {
    const terms = termsOf(n)
    if (terms.size <= 1 || (uses.get(n) ?? 0) <= 1) return terms
    let one = kept.get(n)
    if (!one) {
      one = new Map()
      const whole = build(n)
      if (isConst(whole)) add(one, whole.value, [])
      else add(one, 1, [whole])
      kept.set(n, one)
    }
    return one
  }
  const termsOf = (n: OptNode): Terms => {
    const known = expanded.get(n)
    if (known) return known
    const terms: Terms = new Map()
    switch (n.operation) {
      case 'const':
        add(terms, n.value, [])
        break
      case 'read':
        add(terms, 1, [intern(`r${n.path.join('.')}`, () => n)])
        break
      case 'add':
        for (const o of n.operands) addScaled(terms, 1, o)
        break
      case 'mul': {
        let scale = 1
        const factors: OptNode[] = []
        const sums: OptNode[] = []
        for (const o of n.operands) {
          const own = termsOf(o)
          if (own.size > 1) sums.push(o)
          else if (!own.size) scale = 0
          else
            for (const t of own.values()) {
              scale *= t.scale
              factors.push(...t.factors)
            }
        }
        if (scale === 0) break
        if (sums.length === 1 && !factors.length)
          addScaled(terms, scale, sums[0])
        else add(terms, scale, [...factors, ...sums.map(build)])
        break
      }
      case 'threshold': {
        const [value, at, pass, fail] = n.operands
        const v = build(value)
        const t = build(at)
        if (isConst(v) && isConst(t)) {
          addScaled(terms, 1, v.value >= t.value ? pass : fail)
          break
        }
        const p = build(pass)
        const f = build(fail)
        if (
          isConst(p) &&
          isConst(f) &&
          Number.isFinite(p.value) &&
          Number.isFinite(f.value)
        ) {
          add(terms, f.value, [])
          add(terms, p.value - f.value, [
            compute('threshold', [v, t, constantOf(1), constantOf(0)]),
          ])
        } else if (p === f) addScaled(terms, 1, pass)
        else add(terms, 1, [compute('threshold', [v, t, p, f])])
        break
      }
      default: {
        const whole = compute(n.operation, (n.operands as OptNode[]).map(build))
        if (isConst(whole)) add(terms, whole.value, [])
        else add(terms, 1, [whole])
      }
    }
    expanded.set(n, terms)
    return terms
  }

  const product = ({ scale, factors }: Term): OptNode => {
    if (!factors.length) return constantOf(scale)
    const whole = factors.length === 1 ? factors[0] : compute('mul', factors)
    return scale === 1 ? whole : compute('mul', [constantOf(scale), whole])
  }
  const sumOf = (terms: Iterable<Term>): OptNode => {
    let base = 0
    let left: Term[] = []
    for (const t of terms)
      if (!t.factors.length) base += t.scale
      else if (t.scale !== 0) left.push(t)
    const parts: OptNode[] = []
    while (left.length > 1) {
      const count = new Map<OptNode, number>()
      for (const t of left)
        for (const f of new Set(t.factors))
          count.set(f, (count.get(f) ?? 0) + 1)
      let most: OptNode | undefined
      let times = 1
      for (const [f, n] of count)
        if (n > times || (n === times && most && idOf(f) < idOf(most))) {
          most = f
          times = n
        }
      if (!most) break
      const inside: Term[] = []
      const outside: Term[] = []
      for (const t of left) {
        const at = t.factors.indexOf(most)
        if (at < 0) outside.push(t)
        else
          inside.push({
            scale: t.scale,
            factors: t.factors.filter((_, i) => i !== at),
          })
      }
      const rest = sumOf(inside)
      parts.push(
        isConst(rest)
          ? product({ scale: rest.value, factors: [most] })
          : compute('mul', [most, rest])
      )
      left = outside
    }
    for (const t of left) parts.push(product(t))
    if (!parts.length) return constantOf(base)
    if (base !== 0) parts.push(constantOf(base))
    return parts.length === 1 ? parts[0] : compute('add', parts)
  }
  const built = new Map<OptNode, OptNode>()
  const build = (n: OptNode): OptNode => {
    let b = built.get(n)
    if (!b) {
      b = sumOf(termsOf(n).values())
      built.set(n, b)
    }
    return b
  }
  return formulas.map(build)
}
