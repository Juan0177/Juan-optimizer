import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { addLinTerm, createCanonicalizer, finalizeLin } from './analyzeCanon.js'
import type { DagArg as Arg, FoldedNode as Folded } from './analyzeConvex.js'
import { createDominanceProver, resolveConvexAdd } from './analyzeConvex.js'
import type { KqmFormulaDag } from './formulaDag.js'
import type { KqmFormulaIR } from './formulaIR.js'
import { graphOfDag } from './formulaIR.js'
import { statsRead, throughRes } from './statsRead.js'

const CR_IDX = allSubstatKeys.indexOf('critRate_')
const CD_IDX = allSubstatKeys.indexOf('critDMG_')
const bitOf = (key: SubstatKey) => 1 << allSubstatKeys.indexOf(key)
const CR_BIT = 1 << CR_IDX
const CD_BIT = 1 << CD_IDX

export interface KqmFormulaAnalysis {
  /** Bitmask (in `allSubstatKeys` order) of substats affecting any damage term. */
  damageMask: number
  /** Bitmask (in `allSubstatKeys` order) of substats affecting any constraint. */
  constraintMask: number
  /** Bitmask of substats NOT proven monotone non-decreasing across all outputs (`0` = all monotone). */
  nonMonoMask: number
  /** True iff every substat is proven monotone non-decreasing across all outputs. */
  monotone: boolean
  /** Proven strict dominance: flat key -> percent key that strictly dominates it per roll. */
  flatDominatedBy: Partial<Record<SubstatKey, SubstatKey>>
  /** True iff fixing all non-crit stats leaves total damage proven concave in `critRate_`. */
  critConcave: boolean
}

const FLAT_PAIRS: readonly [SubstatKey, SubstatKey][] = [
  ['atk', 'atk_'],
  ['hp', 'hp_'],
  ['def', 'def_'],
]

const rangeOf = (f: Folded): [number, number] =>
  f.kind === 'const' ? [f.value, f.value] : [f.lo, f.hi]

/** A formula's proofs so far, by its sets and the rolls' values */
interface KnownAnalyses {
  graph: KqmFormulaIR
  /** The columns that are no artifact's stat: the sets' */
  sets: readonly number[]
  bySets: Map<string, KqmFormulaAnalysis>
  /** For any sets, by the rolls' values */
  forAny: Map<string, KqmFormulaAnalysis>
  last?: {
    sets: readonly number[]
    rollValue: readonly number[]
    analysis: KqmFormulaAnalysis
  }
}
const analysisCache = new WeakMap<KqmFormulaDag, KnownAnalyses>()
const ANALYSES_KEPT = 64

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** What is proven for any sets, of the substats that count with these */
function withSets(
  proven: KqmFormulaAnalysis,
  read: ReturnType<typeof statsRead>
): KqmFormulaAnalysis {
  // (the proof also leaves out what adds up to nothing)
  const damageMask = proven.damageMask & read.damage
  const constraintMask = proven.constraintMask & read.needs
  const nonMonoMask = proven.nonMonoMask & (damageMask | constraintMask)
  const flatDominatedBy: KqmFormulaAnalysis['flatDominatedBy'] = {}
  for (const [flat, percent] of FLAT_PAIRS) {
    const flatBit = bitOf(flat)
    const both = flatBit | bitOf(percent)
    if (
      proven.flatDominatedBy[flat] &&
      (damageMask & both) === both &&
      !(constraintMask & flatBit)
    )
      flatDominatedBy[flat] = percent
  }
  return {
    damageMask,
    constraintMask,
    nonMonoMask,
    monotone: nonMonoMask === 0,
    flatDominatedBy,
    critConcave: proven.critConcave,
  }
}

/**
 * Proves exact structural properties of a formula, for all substats, main stats and sets of 0 or
 * more: what is proven there holds for each set and main stat choice, so that one proof serves
 * them all. (With a stat under 0 it is proven for these stats alone.)
 */
export function analyzeKqmFormula(
  dag: KqmFormulaDag,
  baseStats: Float64Array,
  rollValue: readonly number[],
  /** The same formula as a graph, where there is one */
  graph?: KqmFormulaIR
): KqmFormulaAnalysis {
  const { colSubBit, mainOnly } = dag
  let known = analysisCache.get(dag)
  if (!known) {
    const sets = mainOnly.flatMap((main, j) => (main || colSubBit[j] ? [] : j))
    known = {
      graph: graph ?? graphOfDag(dag),
      sets,
      bySets: new Map(),
      forAny: new Map(),
    }
    analysisCache.set(dag, known)
  }
  for (let j = 0; j < colSubBit.length; j++)
    if (baseStats[j] < 0)
      return analyzeKqmFormulaCore(dag, baseStats, rollValue)
  const sets = known.sets.map((j) => baseStats[j])
  const { last, bySets, forAny } = known
  if (
    last &&
    sameNumbers(last.sets, sets) &&
    sameNumbers(last.rollValue, rollValue)
  )
    return last.analysis
  const rolls = `${rollValue}`
  const key = `${sets}|${rolls}`
  let analysis = bySets.get(key)
  if (!analysis) {
    let proven = forAny.get(rolls)
    if (!proven) {
      const least = new Float64Array(baseStats.length)
      proven = analyzeKqmFormulaCore(dag, least, rollValue, true)
      forAny.set(rolls, proven)
    }
    analysis = withSets(proven, statsRead(known.graph, dag.nTerms, baseStats))
    if (bySets.size >= ANALYSES_KEPT) bySets.clear()
    bySets.set(key, analysis)
  }
  known.last = { sets, rollValue: [...rollValue], analysis }
  return analysis
}

function analyzeKqmFormulaCore(
  dag: KqmFormulaDag,
  baseStats: Float64Array,
  rollValue: readonly number[],
  /** Whatever the sets and the main stats that are no substat are */
  any = false
): KqmFormulaAnalysis {
  const { stmts, outputs, nTerms, colSubBit } = dag
  const n = stmts.length
  const folded: Folded[] = new Array(n)
  const subIdxOfCol = new Int32Array(colSubBit.length).fill(-1)
  for (let j = 0; j < colSubBit.length; j++) {
    const bit = colSubBit[j]
    if (bit) subIdxOfCol[j] = Math.clz32(bit) ^ 31
  }
  const subMin = new Float64Array(allSubstatKeys.length)
  for (let j = 0; j < colSubBit.length; j++) {
    const s = subIdxOfCol[j]
    if (s >= 0) subMin[s] = baseStats[j]
  }

  const getArg = (arg: Arg): Folded =>
    arg.kind === 'const' ? { kind: 'const', value: arg.value } : folded[arg.id]

  const isConst = (f: Folded): f is { kind: 'const'; value: number } =>
    f.kind === 'const'

  /** The stats a node may rise with, as far as proven (`nonMonoMask`: those it may fall with) */
  const mayRise = (arg: Arg): number => {
    const f = getArg(arg)
    if (f.kind === 'const' || arg.kind === 'const') return 0
    if (f.kind === 'op') {
      const s = stmts[arg.id]
      return s.op === 'min' || s.op === 'max'
        ? s.args.reduce((mask, a) => mask | mayRise(a), 0)
        : f.mask
    }
    let mask = 0
    for (const [k, w] of f.terms) {
      if (k < 0) mask |= w > 0 ? 1 << (-k - 1) : 0
      else {
        const child = folded[k]
        if (child.kind === 'const') continue
        mask |= w < 0 ? child.nonMonoMask : mayRise({ kind: 'ref', id: k })
      }
    }
    return mask
  }

  const liveDeps: number[][] = new Array(n)
  const boundaryLinByStmt: number[][] = new Array(n)
  const directNonLinMaskByStmt = new Int32Array(n)
  const canon = createCanonicalizer(n, folded)
  const dominanceProver = createDominanceProver(stmts, folded, subMin, canon.id)

  const recordConsumed = (owner: number, arg: Arg, deps: number[]) => {
    if (arg.kind !== 'ref') return
    deps.push(arg.id)
    const f = folded[arg.id]
    if (f.kind === 'lin') {
      if (f.terms.size === 1) {
        const [[k, w]] = f.terms
        if (k < 0 && w === 1 && f.c === 0) {
          directNonLinMaskByStmt[owner] |= 1 << (-k - 1)
          return
        }
      }
      ;(boundaryLinByStmt[owner] ??= []).push(arg.id)
    }
  }

  const critKindOf = (
    f: Folded
  ): 'none' | 'crLin' | 'cdLin' | 'crClamp' | 'critFactor' | 'bad' => {
    if (f.kind === 'const') return 'none'
    const cm = f.mask & (CR_BIT | CD_BIT)
    if (!cm) return 'none'
    if (f.kind === 'op') return f.critKind
    if (f.nonMonoMask & (CR_BIT | CD_BIT)) return 'bad'
    if (cm === CR_BIT) {
      let ok = f.lo >= -1e-12
      for (const [k, w] of f.terms) {
        if (k < 0) {
          if (-k - 1 === CR_IDX && w > 0) continue
          if ((1 << (-k - 1)) & CR_BIT) ok = false
        } else {
          const child = folded[k]
          if (child.kind !== 'const' && child.mask & CR_BIT) ok = false
        }
      }
      return ok ? 'crLin' : 'bad'
    }
    if (cm === CD_BIT) {
      let ok = f.lo >= -1e-12
      for (const [k, w] of f.terms) {
        if (k < 0) {
          if (-k - 1 === CD_IDX && w > 0) continue
          if ((1 << (-k - 1)) & CD_BIT) ok = false
        } else {
          const child = folded[k]
          if (child.kind !== 'const' && child.mask & CD_BIT) ok = false
        }
      }
      return ok ? 'cdLin' : 'bad'
    }
    for (const [k, w] of f.terms) {
      if (k < 0) return 'bad'
      const child = folded[k]
      if (child.kind === 'const') continue
      if (child.mask & (CR_BIT | CD_BIT)) {
        if (w < 0 || child.kind !== 'op' || child.critKind !== 'critFactor')
          return 'bad'
      }
    }
    return 'critFactor'
  }

  for (let i = 0; i < n; i++) {
    const s = stmts[i]
    switch (s.op) {
      case 'read': {
        const subIdx = subIdxOfCol[s.col]
        if (subIdx >= 0) {
          const terms = new Map<number, number>([[-(subIdx + 1), 1]])
          folded[i] = {
            kind: 'lin',
            c: 0,
            terms,
            mask: 1 << subIdx,
            nonMonoMask: 0,
            lo: subMin[subIdx],
            hi: Number.POSITIVE_INFINITY,
          }
          canon.internLin(i, 0, terms)
        } else if (any) {
          folded[i] = {
            kind: 'op',
            mask: 0,
            nonMonoMask: 0,
            lo: 0,
            hi: Number.POSITIVE_INFINITY,
            critKind: 'none',
          }
        } else {
          folded[i] = { kind: 'const', value: baseStats[s.col] }
        }
        break
      }
      case 'add': {
        let c = 0
        const terms = new Map<number, number>()
        for (const a of s.args) {
          const f = getArg(a)
          if (f.kind === 'const') c += f.value
          else if (f.kind === 'lin') {
            c += f.c
            for (const [k, w] of f.terms) addLinTerm(terms, k, w)
          } else if (a.kind === 'ref') {
            addLinTerm(terms, canon.id[a.id], 1)
          }
        }
        const convex = resolveConvexAdd(
          c,
          terms,
          stmts,
          folded,
          subMin,
          dominanceProver,
          canon.id
        )
        if (convex) {
          folded[i] = convex.node
          liveDeps[i] = convex.deps
          directNonLinMaskByStmt[i] |= convex.directNonLinMask
          canon.internConvexAdd(i, c, terms)
          break
        }
        const lin = finalizeLin(c, terms, folded, subMin, stmts)
        folded[i] = lin
        if (lin.kind === 'lin') {
          const deps: number[] = []
          for (const k of lin.terms.keys()) if (k >= 0) deps.push(k)
          liveDeps[i] = deps
          canon.internLin(i, lin.c, lin.terms)
        }
        break
      }
      case 'mul': {
        let constFactor = 1
        const dynArgs: Arg[] = []
        for (const a of s.args) {
          const f = getArg(a)
          if (f.kind === 'const') constFactor *= f.value
          else dynArgs.push(a)
        }
        if (constFactor === 0 || dynArgs.length === 0) {
          folded[i] = {
            kind: 'const',
            value: dynArgs.length === 0 ? constFactor : 0,
          }
          break
        }
        if (dynArgs.length === 1) {
          const a = dynArgs[0]
          const f = getArg(a)
          if (f.kind === 'lin') {
            const terms = new Map<number, number>()
            for (const [k, w] of f.terms) addLinTerm(terms, k, w * constFactor)
            const lin = finalizeLin(
              f.c * constFactor,
              terms,
              folded,
              subMin,
              stmts
            )
            folded[i] = lin
            if (lin.kind === 'lin') {
              const deps: number[] = []
              for (const k of lin.terms.keys()) if (k >= 0) deps.push(k)
              liveDeps[i] = deps
              canon.internLin(i, lin.c, lin.terms)
            }
            break
          }
          if (a.kind === 'ref') {
            const cid = canon.id[a.id]
            const terms = new Map<number, number>([[cid, constFactor]])
            const lin = finalizeLin(0, terms, folded, subMin, stmts)
            folded[i] = lin
            liveDeps[i] = [cid]
            if (lin.kind === 'lin') canon.internLin(i, lin.c, lin.terms)
            break
          }
        }
        let mask = 0
        let nonMonoMask = 0
        let allNonNeg = constFactor >= 0
        let lo = constFactor
        let hi = constFactor
        let crCount = 0
        let cdCount = 0
        let cfCount = 0
        let critBad = constFactor < 0
        const deps: number[] = []
        for (const a of dynArgs) {
          recordConsumed(i, a, deps)
          const f = getArg(a)
          if (f.kind === 'const') continue
          mask |= f.mask
          nonMonoMask |= f.nonMonoMask
          if (f.lo < -1e-12) {
            allNonNeg = false
          } else if (allNonNeg) {
            lo *= Math.max(0, f.lo)
            hi =
              hi === 0 || f.hi === 0
                ? 0
                : hi === Number.POSITIVE_INFINITY ||
                    f.hi === Number.POSITIVE_INFINITY
                  ? Number.POSITIVE_INFINITY
                  : hi * f.hi
          }
          const ck = critKindOf(f)
          if (ck === 'crClamp' || ck === 'crLin') crCount++
          else if (ck === 'cdLin') cdCount++
          else if (ck === 'critFactor') cfCount++
          else if (ck === 'bad') critBad = true
        }
        if (!allNonNeg) {
          nonMonoMask = mask
          lo = Number.NEGATIVE_INFINITY
          hi = Number.POSITIVE_INFINITY
          critBad = true
        }
        let critKind: 'none' | 'crClamp' | 'critFactor' | 'bad' = 'none'
        if (mask & (CR_BIT | CD_BIT)) {
          if (critBad) critKind = 'bad'
          else if (crCount === 1 && cdCount === 1 && cfCount === 0)
            critKind = 'critFactor'
          else if (cfCount === 1 && crCount === 0 && cdCount === 0)
            critKind = 'critFactor'
          else critKind = 'bad'
        }
        liveDeps[i] = deps
        folded[i] = { kind: 'op', mask, nonMonoMask, lo, hi, critKind }
        canon.internMul(i, constFactor, dynArgs)
        break
      }
      case 'min':
      case 'max': {
        const isMin = s.op === 'min'
        let constAcc = isMin
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY
        let hasConst = false
        const open: Arg[] = []
        for (const a of s.args) {
          const f = getArg(a)
          if (f.kind === 'const') {
            hasConst = true
            constAcc = isMin
              ? Math.min(constAcc, f.value)
              : Math.max(constAcc, f.value)
          } else open.push(a)
        }
        // (what is never under a cap, or never over a floor, does not count)
        const dynArgs = open.filter((a) => {
          const [lo, hi] = rangeOf(getArg(a))
          return !hasConst || !(isMin ? lo >= constAcc : hi <= constAcc)
        })
        if (dynArgs.length === 0) {
          folded[i] = { kind: 'const', value: constAcc }
          break
        }
        let mask = 0
        let nonMonoMask = 0
        let lo = hasConst
          ? constAcc
          : isMin
            ? Number.POSITIVE_INFINITY
            : Number.NEGATIVE_INFINITY
        let hi = hasConst
          ? constAcc
          : isMin
            ? Number.POSITIVE_INFINITY
            : Number.NEGATIVE_INFINITY
        const deps: number[] = []
        for (const a of dynArgs) {
          recordConsumed(i, a, deps)
          const f = getArg(a)
          if (f.kind === 'const') continue
          mask |= f.mask
          nonMonoMask |= f.nonMonoMask
          lo = isMin ? Math.min(lo, f.lo) : Math.max(lo, f.lo)
          hi = isMin ? Math.min(hi, f.hi) : Math.max(hi, f.hi)
        }
        let critKind: 'none' | 'crClamp' | 'critFactor' | 'bad' = 'none'
        if (mask & (CR_BIT | CD_BIT)) {
          if (
            dynArgs.length === 1 &&
            hasConst &&
            ((isMin &&
              constAcc >= 0 &&
              critKindOf(getArg(dynArgs[0])) === 'crLin') ||
              (!isMin &&
                constAcc === 0 &&
                (critKindOf(getArg(dynArgs[0])) === 'crClamp' ||
                  critKindOf(getArg(dynArgs[0])) === 'crLin')))
          )
            critKind = 'crClamp'
          else critKind = 'bad'
        }
        liveDeps[i] = deps
        folded[i] = { kind: 'op', mask, nonMonoMask, lo, hi, critKind }
        canon.internMinMax(i, s.op, hasConst, constAcc, dynArgs)
        break
      }
      case 'threshold': {
        const val = getArg(s.val)
        const thr = getArg(s.thr)
        if (isConst(val) && isConst(thr)) {
          const chosen = val.value >= thr.value ? s.pass : s.fail
          folded[i] = getArg(chosen)
          if (chosen.kind === 'ref') {
            liveDeps[i] = [chosen.id]
            canon.alias(i, chosen.id)
          }
          break
        }
        const pass = getArg(s.pass)
        const fail = getArg(s.fail)
        const deps: number[] = []
        recordConsumed(i, s.val, deps)
        recordConsumed(i, s.thr, deps)
        recordConsumed(i, s.pass, deps)
        recordConsumed(i, s.fail, deps)
        const mask =
          (val.kind === 'const' ? 0 : val.mask) |
          (thr.kind === 'const' ? 0 : thr.mask) |
          (pass.kind === 'const' ? 0 : pass.mask) |
          (fail.kind === 'const' ? 0 : fail.mask)
        const [passLo, passHi] = rangeOf(pass)
        const [failLo, failHi] = rangeOf(fail)
        const nonMonoMask =
          isConst(thr) && passLo >= failHi
            ? (val.kind === 'const' ? 0 : val.nonMonoMask) |
              (pass.kind === 'const' ? 0 : pass.nonMonoMask) |
              (fail.kind === 'const' ? 0 : fail.nonMonoMask)
            : mask
        liveDeps[i] = deps
        folded[i] = {
          kind: 'op',
          mask,
          nonMonoMask,
          lo: Math.min(passLo, failLo),
          hi: Math.max(passHi, failHi),
          critKind: mask & (CR_BIT | CD_BIT) ? 'bad' : 'none',
        }
        canon.internOp(i, s)
        break
      }
      case 'res': {
        const a = getArg(s.arg)
        if (isConst(a)) {
          folded[i] = { kind: 'const', value: throughRes(a.value) }
          break
        }
        const deps: number[] = []
        recordConsumed(i, s.arg, deps)
        liveDeps[i] = deps
        // (it falls as RES rises: a stat that only lowers RES only adds damage)
        folded[i] = {
          kind: 'op',
          mask: a.mask,
          nonMonoMask: mayRise(s.arg),
          lo: a.hi === Number.POSITIVE_INFINITY ? 0 : throughRes(a.hi),
          hi:
            a.lo === Number.NEGATIVE_INFINITY
              ? Number.POSITIVE_INFINITY
              : throughRes(a.lo),
          critKind: a.mask & (CR_BIT | CD_BIT) ? 'bad' : 'none',
        }
        canon.internOp(i, s)
        break
      }
      case 'sum_frac': {
        const a = getArg(s.a)
        const b = getArg(s.b)
        if (isConst(a) && isConst(b)) {
          folded[i] = { kind: 'const', value: a.value / (a.value + b.value) }
          break
        }
        const deps: number[] = []
        recordConsumed(i, s.a, deps)
        recordConsumed(i, s.b, deps)
        const mask =
          (a.kind === 'const' ? 0 : a.mask) | (b.kind === 'const' ? 0 : b.mask)
        const [aLo, aHi] = rangeOf(a)
        const valid = isConst(b) && b.value > 0 && aLo >= -1e-12
        const nonMonoMask = valid
          ? a.kind === 'const'
            ? 0
            : a.nonMonoMask
          : mask
        const lo = valid
          ? Math.max(0, aLo) / (Math.max(0, aLo) + b.value)
          : Number.NEGATIVE_INFINITY
        const hi = valid
          ? aHi === Number.POSITIVE_INFINITY
            ? 1
            : aHi / (aHi + b.value)
          : Number.POSITIVE_INFINITY
        liveDeps[i] = deps
        folded[i] = {
          kind: 'op',
          mask,
          nonMonoMask,
          lo,
          hi,
          critKind: mask & (CR_BIT | CD_BIT) ? 'bad' : 'none',
        }
        canon.internOp(i, s)
        break
      }
    }
  }

  let damageMask = 0
  let constraintMask = 0
  let nonMonoMask = 0
  let critConcave = true
  const reachable = new Uint8Array(n)
  const queue: number[] = []
  const boundaryLin = new Set<number>()
  let directNonLinSubMask = 0

  outputs.forEach((arg, idx) => {
    const f = getArg(arg)
    if (f.kind === 'const') return
    if (arg.kind === 'ref') {
      if (!reachable[arg.id]) {
        reachable[arg.id] = 1
        queue.push(arg.id)
      }
      if (f.kind === 'lin') {
        if (f.terms.size === 1) {
          const [[k, w]] = f.terms
          if (k < 0 && w === 1 && f.c === 0)
            directNonLinSubMask |= 1 << (-k - 1)
          else boundaryLin.add(arg.id)
        } else {
          boundaryLin.add(arg.id)
        }
      }
    }
    nonMonoMask |= f.nonMonoMask
    if (idx < nTerms) {
      damageMask |= f.mask
      const ck = critKindOf(f)
      if (ck !== 'none' && ck !== 'critFactor') critConcave = false
    } else {
      constraintMask |= f.mask
      if (f.mask & (CR_BIT | CD_BIT)) critConcave = false
    }
  })
  if (nonMonoMask & (CR_BIT | CD_BIT)) critConcave = false

  while (queue.length) {
    const id = queue.pop()!
    directNonLinSubMask |= directNonLinMaskByStmt[id]
    const bList = boundaryLinByStmt[id]
    if (bList) for (const b of bList) boundaryLin.add(b)
    const deps = liveDeps[id]
    if (deps)
      for (const d of deps)
        if (!reachable[d]) {
          reachable[d] = 1
          queue.push(d)
        }
  }

  // Prove flat-vs-percent strict dominance on every reachable boundary linear node
  // (requires monotonicity only in `flat` and `pct`, not in unrelated stats like `critRate_`)
  const flatDominatedBy: Partial<Record<SubstatKey, SubstatKey>> = {}
  for (const [flatKey, pctKey] of FLAT_PAIRS) {
    const fIdx = allSubstatKeys.indexOf(flatKey)
    const pIdx = allSubstatKeys.indexOf(pctKey)
    const fBit = 1 << fIdx
    const pBit = 1 << pIdx
    if (!(damageMask & fBit) || !(damageMask & pBit)) continue
    if (nonMonoMask & (fBit | pBit)) continue
    if (constraintMask & fBit) continue
    if (directNonLinSubMask & fBit) continue
    const fTerm = -(fIdx + 1)
    const pTerm = -(pIdx + 1)
    const fRoll = rollValue[fIdx]
    const pRoll = rollValue[pIdx]
    let ok = true
    let sawFlat = false
    for (const id of boundaryLin) {
      const node = folded[id]
      if (node.kind !== 'lin') continue
      const wF = node.terms.get(fTerm) ?? 0
      if (wF === 0) continue
      sawFlat = true
      const wP = node.terms.get(pTerm) ?? 0
      if (wF < 0 || wP <= 0 || wP * pRoll <= wF * fRoll * (1 + 1e-9)) {
        ok = false
        break
      }
    }
    if (ok && sawFlat) flatDominatedBy[flatKey] = pctKey
  }

  return {
    damageMask,
    constraintMask,
    nonMonoMask,
    monotone: nonMonoMask === 0,
    flatDominatedBy,
    critConcave,
  }
}
