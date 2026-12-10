import type { DagArg, DagStmt, FoldedNode } from './analyzeConvex.js'

const normNum = (v: number): number => (v === 0 ? 0 : v)

const mulRange = (w: number, lo: number, hi: number): [number, number] =>
  w >= 0 ? [w * lo, w * hi] : [w * hi, w * lo]

export function addLinTerm(
  terms: Map<number, number>,
  key: number,
  weight: number
) {
  if (weight === 0) return
  const next = (terms.get(key) ?? 0) + weight
  if (Math.abs(next) <= 1e-15) terms.delete(key)
  else terms.set(key, next)
}

export function finalizeLin(
  c: number,
  terms: Map<number, number>,
  folded: readonly FoldedNode[],
  subMin: Float64Array
): FoldedNode {
  if (terms.size === 0) return { kind: 'const', value: c }
  let mask = 0
  let nonMonoMask = 0
  let lo = c
  let hi = c
  for (const [key, w] of terms) {
    if (key < 0) {
      const subIdx = -key - 1
      const bit = 1 << subIdx
      mask |= bit
      if (w < 0) {
        nonMonoMask |= bit
        lo = Number.NEGATIVE_INFINITY
        hi =
          hi === Number.POSITIVE_INFINITY
            ? Number.POSITIVE_INFINITY
            : hi + w * subMin[subIdx]
      } else {
        lo =
          lo === Number.NEGATIVE_INFINITY
            ? Number.NEGATIVE_INFINITY
            : lo + w * subMin[subIdx]
        hi = Number.POSITIVE_INFINITY
      }
    } else {
      const node = folded[key]
      if (node.kind === 'const') {
        lo += w * node.value
        hi += w * node.value
        continue
      }
      mask |= node.mask
      const [nLo, nHi] = mulRange(w, node.lo, node.hi)
      lo = Number.isNaN(lo + nLo) ? Number.NEGATIVE_INFINITY : lo + nLo
      hi = Number.isNaN(hi + nHi) ? Number.POSITIVE_INFINITY : hi + nHi
      nonMonoMask |= w < 0 ? node.mask : node.nonMonoMask
    }
  }
  return { kind: 'lin', c, terms, mask, nonMonoMask, lo, hi }
}

function linKey(
  prefix: string,
  c: number,
  terms: ReadonlyMap<number, number>
): string | undefined {
  if (Number.isNaN(c)) return undefined
  const nc = normNum(c)
  if (terms.size === 1) {
    const [[k, w]] = terms
    if (Number.isNaN(w)) return undefined
    return `${prefix}:${nc}|${k}:${normNum(w)}`
  }
  const entries = Array.from(terms.entries())
  entries.sort((a, b) => a[0] - b[0])
  let out = `${prefix}:${nc}|`
  for (let i = 0; i < entries.length; i++) {
    const [k, w] = entries[i]
    if (Number.isNaN(w)) return undefined
    if (i > 0) out += ','
    out += `${k}:${normNum(w)}`
  }
  return out
}

/**
 * Exact structural hash-consing for `analyzeKqmFormula`: maps each statement id to the earliest
 * statement id proven identical under the folded constants, so equal sub-expressions subtracted
 * in an `add` cancel cleanly.
 */
export function createCanonicalizer(n: number, folded: readonly FoldedNode[]) {
  const id = new Int32Array(n)
  for (let i = 0; i < n; i++) id[i] = i
  const table = new Map<string, number>()

  const intern = (stmtId: number, key: string | undefined): number => {
    if (key === undefined) return (id[stmtId] = stmtId)
    const prev = table.get(key)
    if (prev !== undefined) return (id[stmtId] = prev)
    table.set(key, stmtId)
    return (id[stmtId] = stmtId)
  }

  const argKey = (a: DagArg): string | undefined => {
    if (a.kind === 'const')
      return Number.isNaN(a.value) ? undefined : `c:${normNum(a.value)}`
    const f = folded[a.id]
    if (f.kind === 'const')
      return Number.isNaN(f.value) ? undefined : `c:${normNum(f.value)}`
    return `r:${id[a.id]}`
  }

  const internLin = (
    stmtId: number,
    c: number,
    terms: ReadonlyMap<number, number>
  ): number => {
    // `0 + 1 * op` is identical to `op`, so later ops see the same canonical ref
    if (c === 0 && terms.size === 1) {
      const [[k, w]] = terms
      if (k >= 0 && w === 1) return (id[stmtId] = k)
    }
    return intern(stmtId, linKey('l', c, terms))
  }

  const internConvexAdd = (
    stmtId: number,
    c: number,
    terms: ReadonlyMap<number, number>
  ): number => intern(stmtId, linKey('ca', c, terms))

  const internMul = (
    stmtId: number,
    constFactor: number,
    dynArgs: readonly DagArg[]
  ): number => {
    if (Number.isNaN(constFactor)) return (id[stmtId] = stmtId)
    const nf = normNum(constFactor)
    if (dynArgs.length === 2) {
      const a = dynArgs[0]
      const b = dynArgs[1]
      if (a.kind !== 'ref' || b.kind !== 'ref') return (id[stmtId] = stmtId)
      const ca = id[a.id]
      const cb = id[b.id]
      return intern(
        stmtId,
        ca <= cb ? `m:${nf}|${ca},${cb}` : `m:${nf}|${cb},${ca}`
      )
    }
    const ids: number[] = []
    for (const a of dynArgs) {
      if (a.kind !== 'ref') return (id[stmtId] = stmtId)
      ids.push(id[a.id])
    }
    ids.sort((a, b) => a - b)
    return intern(stmtId, `m:${nf}|${ids.join(',')}`)
  }

  const internMinMax = (
    stmtId: number,
    op: 'min' | 'max',
    hasConst: boolean,
    constAcc: number,
    dynArgs: readonly DagArg[]
  ): number => {
    if (hasConst && Number.isNaN(constAcc)) return (id[stmtId] = stmtId)
    const cPart = hasConst ? String(normNum(constAcc)) : ''
    if (dynArgs.length === 1) {
      const a = dynArgs[0]
      if (a.kind !== 'ref') return (id[stmtId] = stmtId)
      return intern(stmtId, `${op}:${cPart}|${id[a.id]}`)
    }
    const ids: number[] = []
    for (const a of dynArgs) {
      if (a.kind !== 'ref') return (id[stmtId] = stmtId)
      ids.push(id[a.id])
    }
    ids.sort((a, b) => a - b)
    let argPart = String(ids[0])
    for (let j = 1; j < ids.length; j++) {
      if (ids[j] !== ids[j - 1]) argPart += `,${ids[j]}`
    }
    return intern(stmtId, `${op}:${cPart}|${argPart}`)
  }

  const internOp = (
    stmtId: number,
    stmt: Extract<DagStmt, { op: 'threshold' | 'res' | 'sum_frac' }>
  ): number => {
    switch (stmt.op) {
      case 'threshold': {
        const kv = argKey(stmt.val)
        const kt = argKey(stmt.thr)
        const kp = argKey(stmt.pass)
        const kf = argKey(stmt.fail)
        if (!kv || !kt || !kp || !kf) return (id[stmtId] = stmtId)
        return intern(stmtId, `t:${kv}|${kt}|${kp}|${kf}`)
      }
      case 'res': {
        const ka = argKey(stmt.arg)
        return intern(stmtId, ka ? `res:${ka}` : undefined)
      }
      case 'sum_frac': {
        const ka = argKey(stmt.a)
        const kb = argKey(stmt.b)
        if (!ka || !kb) return (id[stmtId] = stmtId)
        return intern(stmtId, `sf:${ka}|${kb}`)
      }
    }
  }

  const alias = (stmtId: number, targetId: number): number =>
    (id[stmtId] = id[targetId])

  return {
    id,
    internLin,
    internConvexAdd,
    internMul,
    internMinMax,
    internOp,
    alias,
  }
}
