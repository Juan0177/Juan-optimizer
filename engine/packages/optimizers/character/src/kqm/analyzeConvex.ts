import { allSubstatKeys } from '@genshin-optimizer/gi/consts'

const CR_BIT = 1 << allSubstatKeys.indexOf('critRate_')
const CD_BIT = 1 << allSubstatKeys.indexOf('critDMG_')

export type DagArg =
  | { kind: 'const'; value: number }
  | { kind: 'ref'; id: number }

export type DagStmt =
  | { op: 'read'; col: number }
  | { op: 'add'; args: DagArg[] }
  | { op: 'mul'; args: DagArg[] }
  | { op: 'min'; args: DagArg[] }
  | { op: 'max'; args: DagArg[] }
  | { op: 'threshold'; val: DagArg; thr: DagArg; pass: DagArg; fail: DagArg }
  | { op: 'res'; arg: DagArg }
  | { op: 'sum_frac'; a: DagArg; b: DagArg }

export type FoldedNode =
  | { kind: 'const'; value: number }
  | {
      kind: 'lin'
      c: number
      /** term id (negative = substat bit index `-(subIdx + 1)`, non-negative = stmt id) -> weight */
      terms: Map<number, number>
      mask: number
      nonMonoMask: number
      lo: number
      hi: number
    }
  | {
      kind: 'op'
      mask: number
      nonMonoMask: number
      lo: number
      hi: number
      /** Exact crit shape when `mask & (CR_BIT | CD_BIT)` is non-zero */
      critKind: 'none' | 'crClamp' | 'critFactor' | 'bad'
    }

const TOL = 1e-12

const mulRange = (w: number, lo: number, hi: number): [number, number] =>
  w >= 0 ? [w * lo, w * hi] : [w * hi, w * lo]

const safeAdd = (a: number, b: number, fallback: number): number => {
  const s = a + b
  return Number.isNaN(s) ? fallback : s
}

const safeMulPos = (a: number, b: number): number => {
  if (a === 0 || b === 0) return 0
  if (a === Number.POSITIVE_INFINITY || b === Number.POSITIVE_INFINITY)
    return Number.POSITIVE_INFINITY
  return a * b
}

function argRange(
  arg: DagArg,
  folded: readonly FoldedNode[]
): [number, number] {
  if (arg.kind === 'const') return [arg.value, arg.value]
  const f = folded[arg.id]
  return f.kind === 'const' ? [f.value, f.value] : [f.lo, f.hi]
}

function extractMulFactors(
  id: number,
  stmts: readonly DagStmt[],
  folded: readonly FoldedNode[]
): { constFactor: number; dynRefs: number[] } | undefined {
  const s = stmts[id]
  if (s.op !== 'mul') return undefined
  let constFactor = 1
  const dynRefs: number[] = []
  for (const a of s.args) {
    if (a.kind === 'const') {
      constFactor *= a.value
    } else {
      const f = folded[a.id]
      if (f.kind === 'const') constFactor *= f.value
      else dynRefs.push(a.id)
    }
  }
  return { constFactor, dynRefs }
}

/**
 * Recognizes a linear node equal to `k * (1 - p)` with `k > 0` and `p` monotone non-decreasing in
 * `[0, 1]` (e.g. Stellar/Lunar non-crit probability `1 - clamp(CR, 0, 1)`).
 */
function matchOneMinusUnit(
  id: number,
  folded: readonly FoldedNode[]
): { p: number; k: number } | undefined {
  const f = folded[id]
  if (f.kind !== 'lin' || f.terms.size !== 1 || f.c <= 0) return undefined
  const [[p, w]] = f.terms
  if (p < 0 || w >= 0) return undefined
  const k = -w
  if (Math.abs(f.c - k) > TOL * Math.max(1, k)) return undefined
  const fp = folded[p]
  if (
    fp.kind === 'const' ||
    fp.nonMonoMask !== 0 ||
    fp.lo < -TOL ||
    fp.hi > 1 + TOL
  )
    return undefined
  return { p, k }
}

/** A linear node equal to `k * p` with `k > 0` (`p` as in the linear nodes) */
function matchMultiple(
  id: number,
  folded: readonly FoldedNode[]
): { p: number; k: number } | undefined {
  const f = folded[id]
  if (f.kind !== 'lin' || f.terms.size !== 1 || f.c !== 0) return undefined
  const [[p, k]] = f.terms
  return p >= 0 && k > 0 ? { p, k } : undefined
}

function isUnitMono(id: number, folded: readonly FoldedNode[]): boolean {
  const f = folded[id]
  return (
    f.kind !== 'const' && f.nonMonoMask === 0 && f.lo >= -TOL && f.hi <= 1 + TOL
  )
}

/**
 * Sound structural dominance prover: returns `true` only when `val(aId) >= val(bId)` for all
 * substat values `>= subMin`. Used to prove `(1 - p) * B + p * A` is monotone non-decreasing in
 * `p` when `A >= B` (e.g. Stellar Swirl / Lunar crit vs non-crit ranked contribution sums).
 */
export function createDominanceProver(
  stmts: readonly DagStmt[],
  folded: readonly FoldedNode[],
  subMin: Float64Array,
  canonId?: Int32Array
) {
  const n = stmts.length
  const cache = new Map<number, boolean>()
  const canon = (id: number) => (canonId ? canonId[id] : id)

  const nonNegKey = (key: number): boolean => {
    if (key < 0) return subMin[-key - 1] >= -TOL
    const f = folded[key]
    return f.kind === 'const' ? f.value >= -TOL : f.lo >= -TOL
  }

  const constVal = (a: DagArg): number | undefined => {
    if (a.kind === 'const') return a.value
    const f = folded[a.id]
    return f.kind === 'const' ? f.value : undefined
  }

  const sameArg = (a: DagArg, b: DagArg): boolean => {
    const va = constVal(a)
    const vb = constVal(b)
    if (va !== undefined && vb !== undefined)
      return Math.abs(va - vb) <= TOL * Math.max(1, Math.abs(vb))
    return (
      va === undefined &&
      vb === undefined &&
      a.kind === 'ref' &&
      b.kind === 'ref' &&
      canon(a.id) === canon(b.id)
    )
  }

  const dominatesArg = (a: DagArg, b: DagArg): boolean => {
    if (a.kind === 'const' && b.kind === 'const')
      return a.value >= b.value - TOL
    const [aLo] = argRange(a, folded)
    const [, bHi] = argRange(b, folded)
    if (aLo >= bHi - TOL) return true
    if (a.kind === 'ref' && b.kind === 'ref') return dominates(a.id, b.id)
    return false
  }

  const dominatesAdd = (
    aArgs: readonly DagArg[],
    bArgs: readonly DagArg[]
  ): boolean => {
    if (aArgs.length !== bArgs.length) return false
    let allPos = true
    for (let i = 0; i < aArgs.length; i++) {
      if (!dominatesArg(aArgs[i], bArgs[i])) {
        allPos = false
        break
      }
    }
    if (allPos) return true
    const usedA = new Uint8Array(aArgs.length)
    const remB: DagArg[] = []
    for (const b of bArgs) {
      let matched = false
      for (let i = 0; i < aArgs.length; i++) {
        if (!usedA[i] && sameArg(aArgs[i], b)) {
          usedA[i] = 1
          matched = true
          break
        }
      }
      if (!matched) remB.push(b)
    }
    const remA: DagArg[] = []
    for (let i = 0; i < aArgs.length; i++) if (!usedA[i]) remA.push(aArgs[i])
    if (remB.length > 16) return false
    const matchA = new Int32Array(remA.length).fill(-1)
    const tryMatch = (bi: number, seen: Uint8Array): boolean => {
      for (let ai = 0; ai < remA.length; ai++) {
        if (seen[ai] || !dominatesArg(remA[ai], remB[bi])) continue
        seen[ai] = 1
        if (matchA[ai] === -1 || tryMatch(matchA[ai], seen)) {
          matchA[ai] = bi
          return true
        }
      }
      return false
    }
    for (let bi = 0; bi < remB.length; bi++) {
      if (!tryMatch(bi, new Uint8Array(remA.length))) return false
    }
    return true
  }

  const dominatesFactors = (
    posFactors: readonly number[],
    negFactors: readonly number[]
  ): boolean => {
    for (const r of posFactors) if (!nonNegKey(r)) return false
    for (const r of negFactors) if (!nonNegKey(r)) return false
    const used = new Uint8Array(posFactors.length)
    // Exact canonical id matches first
    const remNeg: number[] = []
    for (const b of negFactors) {
      let matched = false
      const cb = canon(b)
      for (let i = 0; i < posFactors.length; i++) {
        if (!used[i] && canon(posFactors[i]) === cb) {
          used[i] = 1
          matched = true
          break
        }
      }
      if (!matched) remNeg.push(b)
    }
    for (const b of remNeg) {
      let matched = false
      for (let i = 0; i < posFactors.length; i++) {
        if (!used[i] && dominates(posFactors[i], b)) {
          used[i] = 1
          matched = true
          break
        }
      }
      if (!matched) return false
    }
    // Every extra unmatched factor in `posFactors` must be >= 1 (e.g. `1 + critDMG`)
    for (let i = 0; i < posFactors.length; i++) {
      if (used[i]) continue
      const f = folded[posFactors[i]]
      const lo = f.kind === 'const' ? f.value : f.lo
      if (lo < 1 - TOL) return false
    }
    return true
  }

  const dominatesLin = (
    fa: Extract<FoldedNode, { kind: 'lin' }>,
    fb: Extract<FoldedNode, { kind: 'lin' }>
  ): boolean => {
    if (fa.c < fb.c - TOL) return false
    const remA: [number, number][] = []
    const remB: [number, number][] = []
    for (const [k, wb] of fb.terms) {
      const wa = fa.terms.get(k)
      if (wa !== undefined) {
        if (Math.abs(wa - wb) <= TOL * Math.max(1, Math.abs(wb))) continue
        if (wa > wb && nonNegKey(k)) {
          remA.push([k, wa - wb])
          continue
        }
        // (`fa`'s smaller share of the term is left out below: sound only when it adds, never subtracts)
        if (wa < 0 || !nonNegKey(k)) return false
      }
      if (wb <= 0 || k < 0) return false
      remB.push([k, wb])
    }
    for (const [k, wa] of fa.terms) {
      if (!fb.terms.has(k)) remA.push([k, wa])
    }
    const usedA = new Uint8Array(remA.length)
    for (const [kb, wb] of remB) {
      let matched = false
      for (let i = 0; i < remA.length; i++) {
        if (usedA[i]) continue
        const [ka, wa] = remA[i]
        if (
          ka >= 0 &&
          wa > 0 &&
          nonNegKey(ka) &&
          dominatesScaled(ka, wa, kb, wb)
        ) {
          usedA[i] = 1
          matched = true
          break
        }
      }
      if (!matched) return false
    }
    for (let i = 0; i < remA.length; i++) {
      if (usedA[i]) continue
      const [ka, wa] = remA[i]
      if (wa < -TOL || !nonNegKey(ka)) return false
    }
    return true
  }

  /** Proves `wa * val(aId) >= wb * val(bId)` for `wa > 0, wb > 0`. */
  const dominatesScaled = (
    aId: number,
    wa: number,
    bId: number,
    wb: number
  ): boolean => {
    if (wa >= wb - TOL * Math.max(1, wb) && dominates(aId, bId)) return true
    const sa = stmts[aId]
    if (sa.op === 'mul') {
      const mA = extractMulFactors(aId, stmts, folded)!
      if (
        wa * mA.constFactor >= wb - TOL * Math.max(1, wb) &&
        dominatesFactors(mA.dynRefs, [bId])
      )
        return true
      const sb = stmts[bId]
      if (sb.op === 'mul') {
        const mB = extractMulFactors(bId, stmts, folded)!
        const cA = wa * mA.constFactor
        const cB = wb * mB.constFactor
        if (
          cB > 0 &&
          cA >= cB - TOL * Math.max(1, cB) &&
          dominatesFactors(mA.dynRefs, mB.dynRefs)
        )
          return true
      }
    }
    return false
  }

  const dominates = (aId: number, bId: number): boolean => {
    const ca = canon(aId)
    const cb = canon(bId)
    if (ca === cb) return true
    const key = aId * n + bId
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    let ok = computeDominates(aId, bId)
    if (!ok && (ca !== aId || cb !== bId)) ok = dominates(ca, cb)
    cache.set(key, ok)
    return ok
  }

  const computeDominates = (aId: number, bId: number): boolean => {
    const fa = folded[aId]
    const fb = folded[bId]
    const aLo = fa.kind === 'const' ? fa.value : fa.lo
    const bHi = fb.kind === 'const' ? fb.value : fb.hi
    if (aLo >= bHi - TOL) return true
    if (fa.kind === 'const' || fb.kind === 'const') return false

    const sa = stmts[aId]
    const sb = stmts[bId]

    if (sa.op === 'add' && sb.op === 'add' && dominatesAdd(sa.args, sb.args))
      return true

    if (sa.op === 'mul') {
      const mA = extractMulFactors(aId, stmts, folded)!
      if (mA.constFactor >= 1 - TOL && dominatesFactors(mA.dynRefs, [bId]))
        return true
      if (sb.op === 'mul') {
        const mB = extractMulFactors(bId, stmts, folded)!
        if (
          mB.constFactor > 0 &&
          mA.constFactor >=
            mB.constFactor - TOL * Math.max(1, mB.constFactor) &&
          dominatesFactors(mA.dynRefs, mB.dynRefs)
        )
          return true
      }
    }

    if (sa.op === 'max' && sb.op === 'max') {
      for (let j = 0; j < sb.args.length; j++) {
        const bj = sb.args[j]
        if (j < sa.args.length && dominatesArg(sa.args[j], bj)) continue
        let found = false
        for (let i = 0; i < sa.args.length; i++) {
          if (dominatesArg(sa.args[i], bj)) {
            found = true
            break
          }
        }
        if (!found) return false
      }
      return true
    }

    if (sa.op === 'min' && sb.op === 'min') {
      for (let i = 0; i < sa.args.length; i++) {
        const ai = sa.args[i]
        if (i < sb.args.length && dominatesArg(ai, sb.args[i])) continue
        let found = false
        for (let j = 0; j < sb.args.length; j++) {
          if (dominatesArg(ai, sb.args[j])) {
            found = true
            break
          }
        }
        if (!found) return false
      }
      return true
    }

    if (fa.kind === 'lin' && fb.kind === 'lin') return dominatesLin(fa, fb)

    return false
  }

  return { dominates, dominatesFactors }
}

interface ConvexMulTerm {
  key: number
  weight: number
  factors: number[]
}

/**
 * Checks whether an `add` node's flattened linear combination contains monotone convex combinations
 * `w * (1 - p) * B + w * p * A` (with `A >= B`) or `-w * p + wPos * p * A` (with `wPos * A >= w`),
 * where `p` is monotone non-decreasing in `[0, 1]`. When matched, returns an `op` node whose
 * `nonMonoMask` does not include `p`'s mask.
 */
export function resolveConvexAdd(
  c: number,
  terms: Map<number, number>,
  stmts: readonly DagStmt[],
  folded: readonly FoldedNode[],
  subMin: Float64Array,
  prover: ReturnType<typeof createDominanceProver>,
  canonId?: Int32Array
):
  | {
      node: Extract<FoldedNode, { kind: 'op' }>
      deps: number[]
      directNonLinMask: number
    }
  | undefined {
  // Fast gate: skip unless a term could participate in a `(1 - p)` / `-p` convex pair
  let candidate = false
  for (const [key, w] of terms) {
    if (key < 0) continue
    if (w < 0 && isUnitMono(key, folded)) {
      candidate = true
      break
    }
    if (
      w > 0 &&
      stmts[key].op === 'mul' &&
      folded[key].kind === 'op' &&
      folded[key].nonMonoMask !== 0
    ) {
      candidate = true
      break
    }
  }
  if (!candidate) return undefined

  const canon = (id: number) => (canonId ? canonId[id] : id)
  const negMuls = new Map<number, ConvexMulTerm[]>()
  const negBare = new Map<number, number>()

  for (const [key, w] of terms) {
    if (key < 0) continue
    if (w < 0 && isUnitMono(key, folded)) {
      negBare.set(key, -w)
      continue
    }
    if (w > 0 && stmts[key].op === 'mul') {
      const m = extractMulFactors(key, stmts, folded)!
      if (m.constFactor <= 0) continue
      for (let j = 0; j < m.dynRefs.length; j++) {
        const om = matchOneMinusUnit(m.dynRefs[j], folded)
        if (!om) continue
        const rest = m.dynRefs.filter((_, idx) => idx !== j)
        const allNonNeg = rest.every((r) => {
          const f = folded[r]
          return f.kind === 'const' ? f.value >= -TOL : f.lo >= -TOL
        })
        if (!allNonNeg) continue
        const list = negMuls.get(om.p)
        const item = { key, weight: w * m.constFactor * om.k, factors: rest }
        if (list) list.push(item)
        else negMuls.set(om.p, [item])
        break
      }
    }
  }
  if (negMuls.size === 0 && negBare.size === 0) return undefined

  const posMuls = new Map<number, ConvexMulTerm[]>()
  for (const [key, w] of terms) {
    if (key < 0 || w <= 0 || stmts[key].op !== 'mul') continue
    const m = extractMulFactors(key, stmts, folded)!
    if (m.constFactor <= 0) continue
    for (let j = 0; j < m.dynRefs.length; j++) {
      const { p, k } = matchMultiple(m.dynRefs[j], folded) ?? {
        p: canon(m.dynRefs[j]),
        k: 1,
      }
      if (!negMuls.has(p) && !negBare.has(p)) continue
      const rest = m.dynRefs.filter((_, idx) => idx !== j)
      const allNonNeg = rest.every((r) => {
        const f = folded[r]
        return f.kind === 'const' ? f.value >= -TOL : f.lo >= -TOL
      })
      if (!allNonNeg) continue
      const list = posMuls.get(p)
      const item = { key, weight: w * m.constFactor * k, factors: rest }
      if (list) list.push(item)
      else posMuls.set(p, [item])
    }
  }
  if (posMuls.size === 0) return undefined

  const factorSummary = (factors: readonly number[]) => {
    let mask = 0
    let nonMonoMask = 0
    let lo = 1
    let hi = 1
    for (const r of factors) {
      const f = folded[r]
      if (f.kind === 'const') {
        lo *= f.value
        hi = safeMulPos(hi, f.value)
      } else {
        mask |= f.mask
        nonMonoMask |= f.nonMonoMask
        lo *= Math.max(0, f.lo)
        hi = safeMulPos(hi, f.hi)
      }
    }
    return { mask, nonMonoMask, lo, hi }
  }

  // Remaining unconsumed fraction of each term key (`1` = untouched, `0` = fully matched)
  const remFrac = new Map<number, number>()
  const remOf = (key: number) => remFrac.get(key) ?? 1
  let mask = 0
  let nonMonoMask = 0
  let lo = c
  let hi = c
  let matchedCount = 0

  for (const [p, negs] of negMuls) {
    const poss = posMuls.get(p)
    if (!poss) continue
    const fp = folded[p]
    if (fp.kind === 'const') continue
    // Exact full-weight pairs first
    for (const neg of negs) {
      if (remOf(neg.key) < 1 - TOL) continue
      for (const pos of poss) {
        if (pos.key === neg.key || remOf(pos.key) < 1 - TOL) continue
        if (
          Math.abs(pos.weight - neg.weight) <= TOL * Math.max(1, neg.weight) &&
          prover.dominatesFactors(pos.factors, neg.factors)
        ) {
          remFrac.set(neg.key, 0)
          remFrac.set(pos.key, 0)
          matchedCount++
          const sPos = factorSummary(pos.factors)
          const sNeg = factorSummary(neg.factors)
          mask |= fp.mask | sPos.mask | sNeg.mask
          nonMonoMask |= sPos.nonMonoMask | sNeg.nonMonoMask
          lo = safeAdd(lo, neg.weight * sNeg.lo, Number.NEGATIVE_INFINITY)
          hi = safeAdd(
            hi,
            safeMulPos(pos.weight, sPos.hi),
            Number.POSITIVE_INFINITY
          )
          break
        }
      }
    }
    // Residual matching when identical `(1 - p) * B` or `p * A` terms merged their weights
    for (const neg of negs) {
      let rN = remOf(neg.key)
      if (rN <= TOL) continue
      for (const pos of poss) {
        const rP = remOf(pos.key)
        if (pos.key === neg.key || rP <= TOL) continue
        if (!prover.dominatesFactors(pos.factors, neg.factors)) continue
        const wN = rN * neg.weight
        const wP = rP * pos.weight
        const take = Math.min(wN, wP)
        rN = Math.max(0, rN - take / neg.weight)
        remFrac.set(neg.key, rN <= TOL ? 0 : rN)
        const nextRP = Math.max(0, rP - take / pos.weight)
        remFrac.set(pos.key, nextRP <= TOL ? 0 : nextRP)
        matchedCount++
        const sPos = factorSummary(pos.factors)
        const sNeg = factorSummary(neg.factors)
        mask |= fp.mask | sPos.mask | sNeg.mask
        nonMonoMask |= sPos.nonMonoMask | sNeg.nonMonoMask
        lo = safeAdd(lo, take * sNeg.lo, Number.NEGATIVE_INFINITY)
        hi = safeAdd(hi, safeMulPos(take, sPos.hi), Number.POSITIVE_INFINITY)
        if (rN <= TOL) break
      }
    }
  }

  for (const [p, wNeg] of negBare) {
    if (remOf(p) <= TOL) continue
    const poss = posMuls.get(p)
    if (!poss) continue
    const fp = folded[p]
    if (fp.kind === 'const') continue
    for (const pos of poss) {
      const rP = remOf(pos.key)
      if (rP <= TOL) continue
      const sPos = factorSummary(pos.factors)
      const wPos = rP * pos.weight
      if (wPos * sPos.lo >= wNeg - TOL) {
        remFrac.set(p, 0)
        remFrac.set(pos.key, 0)
        matchedCount++
        mask |= fp.mask | sPos.mask
        nonMonoMask |= sPos.nonMonoMask
        const diffLo = Math.max(0, wPos * sPos.lo - wNeg)
        const diffHi =
          sPos.hi === Number.POSITIVE_INFINITY
            ? Number.POSITIVE_INFINITY
            : Math.max(0, wPos * sPos.hi - wNeg)
        lo = safeAdd(lo, Math.max(0, fp.lo) * diffLo, Number.NEGATIVE_INFINITY)
        hi = safeAdd(
          hi,
          safeMulPos(Math.max(0, fp.hi), diffHi),
          Number.POSITIVE_INFINITY
        )
        break
      }
    }
  }

  if (matchedCount === 0) return undefined

  const deps: number[] = []
  let directNonLinMask = 0
  for (const [key, rawW] of terms) {
    if (key >= 0) deps.push(key)
    const r = remOf(key)
    if (r <= TOL) continue
    const w = rawW * r
    if (key < 0) {
      const subIdx = -key - 1
      const bit = 1 << subIdx
      mask |= bit
      directNonLinMask |= bit
      if (w < 0) {
        nonMonoMask |= bit
        lo = Number.NEGATIVE_INFINITY
        hi = safeAdd(hi, w * subMin[subIdx], Number.POSITIVE_INFINITY)
      } else {
        lo = safeAdd(lo, w * subMin[subIdx], Number.NEGATIVE_INFINITY)
        hi = Number.POSITIVE_INFINITY
      }
    } else {
      const node = folded[key]
      if (node.kind === 'const') {
        lo += w * node.value
        hi += w * node.value
      } else {
        mask |= node.mask
        const [nLo, nHi] = mulRange(w, node.lo, node.hi)
        lo = safeAdd(lo, nLo, Number.NEGATIVE_INFINITY)
        hi = safeAdd(hi, nHi, Number.POSITIVE_INFINITY)
        nonMonoMask |= w < 0 ? node.mask : node.nonMonoMask
      }
    }
  }

  return {
    node: {
      kind: 'op',
      mask,
      nonMonoMask,
      lo,
      hi,
      critKind: mask & (CR_BIT | CD_BIT) ? 'bad' : 'none',
    },
    deps,
    directNonLinMask,
  }
}
