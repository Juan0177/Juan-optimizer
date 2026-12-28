import type { RotationPace } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InvestResult as ConsPoint } from './investmentResult'

const MAX_CONS = 6
const WAVE = 4
// All six pairs in the four-member interaction case fit in a small search.
const SMALL_LEVEL = 6
const MAX_REFINEMENT = 5
/**
 * Above this many allocations at a cost, phase 2 extends the previous cost's best `BEAM` states
 * by one pull instead of listing them all
 */
const EXHAUSTIVE_ALLOCATIONS = 5000
const BEAM = 256

export interface InvestmentState {
  /** Target constellation per member (in team order) */
  cons: number[]
  /**
   * Each member's signature weapon refinement (in team order): 0 keeps its own weapon; 1–5 its
   * signature at that refinement (a pull for each one above the refinement it already has)
   */
  sig: number[]
}

export const investmentStateKey = ({ cons, sig }: InvestmentState) =>
  `${cons.join(',')}|${sig.join('')}`

/** Result of evaluating one hypothetical investment state */
export interface InvestmentEval {
  dps: number
  seconds?: number
  pace?: RotationPace
  rotationLabel?: string
  /** True when the rotation was auto-adapted for a rotation-changing constellation */
  autoAdapted?: boolean
  /** Resolved rotation text (custom or auto-adapted) played for this evaluation */
  rotationText?: string
  unmet?: boolean
  /** Who misses a requirement */
  unmetMembers?: CharacterKey[]
  point?: ConsPoint
  /** The members' builds it found (KQM), so a state one step above can start from them */
  builds?: ConsPoint['builds']
}

/** A ranked investment path at a specific pull budget */
export interface InvestmentPath extends InvestmentState {
  cost: number
  dps: number
  /** Relative gain vs baseline DPS (e.g. 0.25 = +25%) */
  gainPct: number
  /** Absolute DPS gain vs baseline */
  dpsGain: number
  /** Relative gain per extra pull (gainPct / cost; 0 for cost 0) */
  gainPerPull: number
  seconds?: number
  pace?: RotationPace
  rotationLabel?: string
  autoAdapted?: boolean
  rotationText?: string
  unmet?: boolean
  /** Who misses a requirement */
  unmetMembers?: CharacterKey[]
  /** Someone misses a requirement they meet in the starting team: ranked below the others */
  newlyUnmet?: boolean
  point?: ConsPoint
}

export interface InvestmentAllocation {
  consDelta: number[]
  /** Signature refinements added per member (pulls) */
  sigDelta: number[]
}

/** How many allocations `investmentAllocations` lists at each cost `0..max` */
export function investmentAllocationCounts(
  consRoom: readonly number[],
  sigRoom: readonly number[],
  max: number
): number[] {
  let ways = [1]
  const box = (room: number) => (prev: number[]) => {
    const next = new Array<number>(prev.length + room).fill(0)
    prev.forEach((w, c) => {
      for (let d = 0; d <= room; d++) next[c + d] += w
    })
    return next
  }
  consRoom.forEach((r, i) => {
    ways = box(sigRoom[i] ?? 0)(box(r)(ways))
  })
  return Array.from({ length: max + 1 }, (_, c) => ways[c] ?? 0)
}

/**
 * Every way to spend `cost` pulls across member constellations (`consRoom[i]`) and signature
 * weapon refinements (`sigRoom[i]`: a pull each, R1 first for a member without it)
 */
export function investmentAllocations(
  consRoom: readonly number[],
  sigRoom: readonly number[],
  cost: number
): InvestmentAllocation[] {
  const n = consRoom.length
  const out: InvestmentAllocation[] = []
  const suffixMax = new Array<number>(n + 1).fill(0)
  for (let i = n - 1; i >= 0; i--)
    suffixMax[i] = suffixMax[i + 1] + consRoom[i] + (sigRoom[i] ?? 0)
  const consDelta = new Array<number>(n).fill(0)
  const sigDelta = new Array<number>(n).fill(0)
  const go = (i: number, left: number) => {
    if (left > suffixMax[i]) return
    if (i === n) {
      if (left === 0)
        out.push({ consDelta: [...consDelta], sigDelta: [...sigDelta] })
      return
    }
    const maxSig = Math.min(sigRoom[i] ?? 0, left)
    for (let s = 0; s <= maxSig; s++) {
      sigDelta[i] = s
      const rem = left - s
      const maxC = Math.min(consRoom[i], rem)
      for (let d = 0; d <= maxC; d++) {
        consDelta[i] = d
        go(i + 1, rem - d)
      }
    }
    consDelta[i] = 0
    sigDelta[i] = 0
  }
  go(0, cost)
  return out
}

export interface InvestmentPlanProgress {
  phase: 'singles' | 'paths'
  done: number
  total: number
  memberIndex?: number
  targetCons?: number
  isSig?: boolean
  /** The signature refinement being evaluated (with `isSig`) */
  targetSig?: number
  cost?: number
  maxBudget?: number
}

export interface InvestmentPlan {
  base: InvestmentPath
  /** Successful scores and all legal allocations at each exact cost. */
  coverage: Record<number, { evaluated: number; total: number }>
  /** Top ranked evaluated paths for every pull budget `1..maxBudget` */
  byBudget: Record<number, InvestmentPath[]>
  /** Single highest-DPS path for every pull budget `0..maxBudget` */
  bestByCost: InvestmentPath[]
  /** Single-member evaluations: constellations above base, and signature refinements (by member) */
  singles: {
    cons: Record<number, Record<number, InvestmentEval>>
    sig: Record<number, Record<number, InvestmentEval>>
  }
  maxBudget: number
}

/** Rank exact spend levels in order. Multiplicative estimates guide a bounded
 * search, so the returned paths are the best measured candidates at each cost. */
export async function planInvestments({
  baseCons,
  maxCons,
  baseSig: baseSigIn,
  maxSig,
  baseDps,
  baseSeconds,
  basePoint,
  maxBudget,
  topK = 5,
  margin = 0.015,
  most = 6,
  concurrency = 1,
  evaluate,
  cache = new Map<string, InvestmentEval>(),
  isCancelled = () => false,
  onProgress,
  onSingle,
  onPartial,
}: {
  baseCons: readonly number[]
  maxCons: readonly number[]
  /** Each member's signature refinement now (0: it doesn't have its signature) */
  baseSig?: readonly number[]
  /** The highest signature refinement each member may reach (`baseSig` when it may not) */
  maxSig?: readonly number[]
  baseDps: number
  baseSeconds?: number
  basePoint?: ConsPoint
  maxBudget: number
  topK?: number
  margin?: number
  most?: number
  /** How many evaluations to run in parallel (typically `kqmInvestmentConcurrency()`) */
  concurrency?: number
  /** `from`: a state one step below, whose builds the evaluation starts from */
  evaluate: (
    state: InvestmentState,
    from?: InvestmentState
  ) => Promise<InvestmentEval | undefined>
  /** Reusable evaluation cache keyed by `investmentStateKey(state)` */
  cache?: Map<string, InvestmentEval>
  isCancelled?: () => boolean
  /** Commit singles in a stable order before any dependent job starts. */
  onSingle?: (state: InvestmentState, result: InvestmentEval) => void
  onProgress?: (progress: InvestmentPlanProgress) => void
  /** Fires after each budget level completes so UI can stream partial results immediately */
  onPartial?: (partial: InvestmentPlan) => void
}): Promise<InvestmentPlan | undefined> {
  const workers = Math.max(1, Math.floor(concurrency))
  const n = baseCons.length
  const baseSig = baseCons.map((_, i) => baseSigIn?.[i] ?? 0)
  const rawRoom = baseCons.map((c, i) =>
    Math.max(0, Math.min(MAX_CONS, maxCons[i] ?? c) - c)
  )
  const rawSigRoom = baseSig.map((b, i) =>
    Math.max(0, Math.min(MAX_REFINEMENT, maxSig?.[i] ?? b) - b)
  )
  const totalRoom =
    rawRoom.reduce((a, b) => a + b, 0) + rawSigRoom.reduce((a, b) => a + b, 0)
  const budget = Math.max(0, Math.min(maxBudget, totalRoom))
  const consRoom = rawRoom.map((r) => Math.min(r, budget))
  const sigRoom = rawSigRoom.map((r) => Math.min(r, budget))

  const shortBefore = new Set(basePoint?.unmetMembers)
  const newlyUnmet = ({ unmet, unmetMembers }: InvestmentEval) =>
    !!unmet &&
    (unmetMembers?.some((ck) => !shortBefore.has(ck)) ?? !basePoint?.unmet)

  const toPath = (
    state: InvestmentState,
    cost: number,
    ev: InvestmentEval
  ): InvestmentPath => {
    const dpsGain = ev.dps - baseDps
    const gainPct = baseDps > 0 ? dpsGain / baseDps : 0
    return {
      ...state,
      cost,
      dps: ev.dps,
      dpsGain,
      gainPct,
      gainPerPull: cost > 0 ? gainPct / cost : 0,
      seconds: ev.seconds,
      pace: ev.pace,
      rotationLabel: ev.rotationLabel,
      autoAdapted: ev.autoAdapted,
      rotationText: ev.rotationText,
      unmet: ev.unmet,
      unmetMembers: ev.unmetMembers,
      newlyUnmet: newlyUnmet(ev),
      point: ev.point,
    }
  }

  const baseEval: InvestmentEval = {
    dps: baseDps,
    seconds: baseSeconds,
    pace: basePoint?.pace,
    point: basePoint,
    unmet: basePoint?.unmet,
    unmetMembers: basePoint?.unmetMembers,
  }
  const basePath = toPath(
    { cons: [...baseCons], sig: [...baseSig] },
    0,
    baseEval
  )

  type Known = { state: InvestmentState; ev: InvestmentEval }
  const byCost: Known[][] = [[{ state: basePath, ev: baseEval }]]
  const remember = (
    state: InvestmentState,
    cost: number,
    ev: InvestmentEval
  ) => {
    byCost[cost].push({ state, ev })
    cache.set(investmentStateKey(state), ev)
  }

  // Read the cache only after selection. Hits consume the same logical search
  // budget as misses, even when extra states from another plan are available.
  const batch = async (tasks: { state: InvestmentState }[]) => {
    const results: (InvestmentEval | undefined)[] = []
    let cursor = 0
    const run = async () => {
      while (cursor < tasks.length && !isCancelled()) {
        const index = cursor++
        const { state } = tasks[index]
        results[index] =
          cache.get(investmentStateKey(state)) ?? (await evaluate(state))
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(workers, tasks.length) }, run)
    )
    return results
  }

  const singleCons: Record<number, Record<number, InvestmentEval>> = {}
  const singleSig: Record<number, Record<number, InvestmentEval>> = {}

  // Phase 1: evaluate single-member building blocks up to `budget` (cost 1 first, then 2, 3...)
  const singleTasks: {
    memberIndex: number
    targetCons?: number
    isSig?: boolean
    targetSig?: number
    cost: number
    state: InvestmentState
  }[] = []
  for (let i = 0; i < n; i++) {
    for (let d = 1; d <= sigRoom[i]; d++) {
      const sig = [...baseSig]
      sig[i] = baseSig[i] + d
      singleTasks.push({
        memberIndex: i,
        isSig: true,
        targetSig: sig[i],
        cost: d,
        state: { cons: [...baseCons], sig },
      })
    }
    for (let d = 1; d <= consRoom[i]; d++) {
      const cons = [...baseCons]
      cons[i] = baseCons[i] + d
      singleTasks.push({
        memberIndex: i,
        targetCons: cons[i],
        cost: d,
        state: { cons, sig: [...baseSig] },
      })
    }
  }
  singleTasks.sort((a, b) => a.cost - b.cost || a.memberIndex - b.memberIndex)

  let singleDone = 0
  const aloneConsDps = (i: number, c: number) =>
    c === baseCons[i] ? baseDps : singleCons[i]?.[c]?.dps
  const aloneSigDps = (i: number, r: number) =>
    r === baseSig[i] ? baseDps : singleSig[i]?.[r]?.dps

  /**
   * Estimate a candidate state's DPS from the highest-cost already-evaluated subset(s) of it,
   * scaled by each remaining upgrade's standalone multiplier.
   */
  const estimate = (state: InvestmentState) => {
    for (let cost = byCost.length - 2; cost >= 0; cost--) {
      let sum = 0
      let count = 0
      for (const k of byCost[cost]) {
        let isSubset = true
        for (let i = 0; i < n; i++) {
          if (
            k.state.cons[i] > state.cons[i] ||
            k.state.sig[i] > state.sig[i]
          ) {
            isSubset = false
            break
          }
        }
        if (!isSubset) continue
        let value = k.ev.dps
        for (let i = 0; i < n && Number.isFinite(value); i++) {
          if (state.cons[i] > k.state.cons[i]) {
            const to = aloneConsDps(i, state.cons[i])
            const at = aloneConsDps(i, k.state.cons[i])
            value = to !== undefined && at ? (value * to) / at : Number.NaN
          }
          if (state.sig[i] > k.state.sig[i]) {
            const to = aloneSigDps(i, state.sig[i])
            const at = aloneSigDps(i, k.state.sig[i])
            value = to !== undefined && at ? (value * to) / at : Number.NaN
          }
        }
        if (!Number.isFinite(value)) continue
        sum += value
        count++
      }
      if (count) return sum / count
    }
    return undefined
  }

  // Phase 2: find top-K evaluated paths at each budget `1..budget` in parallel waves with pruning
  const byBudget: Record<number, InvestmentPath[]> = {}
  const coverage: InvestmentPlan['coverage'] = {}
  const bestByCost: InvestmentPath[] = [basePath]
  const allocationCounts = investmentAllocationCounts(consRoom, sigRoom, budget)
  let frontier: InvestmentState[] = [basePath]
  let lastBest: InvestmentPath = basePath
  /** Every state one pull above `state` within the members' room */
  const stepsUp = ({ cons, sig }: InvestmentState) => {
    const out: InvestmentState[] = []
    for (let i = 0; i < n; i++) {
      if (cons[i] - baseCons[i] < consRoom[i])
        out.push({ cons: cons.map((c, j) => (j === i ? c + 1 : c)), sig })
      if (sig[i] - baseSig[i] < sigRoom[i])
        out.push({ cons, sig: sig.map((r, j) => (j === i ? r + 1 : r)) })
    }
    return out
  }
  const statesAt = (cost: number): InvestmentState[] => {
    if (
      most === Number.POSITIVE_INFINITY ||
      allocationCounts[cost] <= EXHAUSTIVE_ALLOCATIONS
    )
      return investmentAllocations(consRoom, sigRoom, cost).map(
        ({ consDelta, sigDelta }) => ({
          cons: baseCons.map((c, i) => c + consDelta[i]),
          sig: baseSig.map((b, i) => b + sigDelta[i]),
        })
      )
    const next = new Map<string, InvestmentState>()
    const add = (state: InvestmentState) =>
      next.set(investmentStateKey(state), state)
    for (const state of frontier) for (const up of stepsUp(state)) add(up)
    return [...next.values()]
  }

  for (let cost = 1; cost <= budget; cost++) {
    if (isCancelled()) return undefined
    byCost[cost] = []
    const singles = singleTasks.filter((task) => task.cost === cost)
    const singleKeys = new Set(
      singles.map((task) => investmentStateKey(task.state))
    )
    const first = singles[0]
    if (first)
      onProgress?.({
        phase: 'singles',
        cost,
        maxBudget: budget,
        done: singleDone,
        total: singleTasks.length,
        memberIndex: first.memberIndex,
        targetCons: first.targetCons,
        isSig: first.isSig,
        targetSig: first.targetSig,
      })
    const complete =
      most === Number.POSITIVE_INFINITY ||
      allocationCounts[cost] <= Math.min(most, SMALL_LEVEL)
    const evaluated: InvestmentPath[] = []
    const pending: { key: string; state: InvestmentState; guess: number }[] = []
    for (const state of statesAt(cost)) {
      const key = investmentStateKey(state)
      if (singleKeys.has(key)) continue
      const guess = complete ? 0 : estimate(state)
      if (guess !== undefined) pending.push({ key, state, guess })
    }
    const tie = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
    pending.sort((a, b) => b.guess - a.guess || tie(a.key, b.key))
    const byOrder = (a: InvestmentPath, b: InvestmentPath) =>
      Number(!!a.newlyUnmet) - Number(!!b.newlyUnmet) ||
      b.dps - a.dps ||
      tie(investmentStateKey(a), investmentStateKey(b))
    // No combination needs a single at its own cost. When the singles alone
    // cannot set a cutoff, start the first wave as soon as a slot is free.
    const limit = Math.min(most, pending.length)
    const ready = complete
      ? limit
      : singles.length < topK
        ? Math.min(WAVE, limit)
        : 0
    const initial = [...singles, ...pending.slice(0, ready)]
    const scores = await batch(initial)
    if (isCancelled()) return undefined
    for (const [i, { state }] of initial.entries()) {
      const ev = scores[i]
      if (!ev) continue
      remember(state, cost, ev)
      evaluated.push(toPath(state, cost, ev))
      const task = singles[i]
      if (!task) continue
      const table = task.isSig ? singleSig : singleCons
      const target = task.targetSig ?? task.targetCons!
      table[task.memberIndex] = { ...table[task.memberIndex], [target]: ev }
      onSingle?.(state, ev)
    }
    singleDone += singles.length
    onProgress?.({
      phase: 'paths',
      done: cost - 1,
      total: budget,
      cost,
      maxBudget: budget,
    })
    evaluated.sort(byOrder)
    for (let i = ready; i < limit; i += WAVE) {
      if (isCancelled()) return undefined
      const bar = evaluated[topK - 1]
      const floor =
        !complete && bar && !bar.newlyUnmet
          ? bar.dps * (1 - margin)
          : Number.NEGATIVE_INFINITY
      const wave = pending
        .slice(i, Math.min(i + WAVE, limit))
        .filter((c) => c.guess >= floor)
      if (!wave.length) break
      const results = await batch(wave)
      if (isCancelled()) return undefined
      for (const [index, { state }] of wave.entries()) {
        const ev = results[index]
        if (!ev) continue
        remember(state, cost, ev)
        evaluated.push(toPath(state, cost, ev))
      }
      evaluated.sort(byOrder)
    }

    // A cost one above the best below can repeat it with one more pull. When nothing measured
    // here does as well (the estimates passed those steps over, or a search found weaker builds
    // for them), measure the steps up from that best, starting from its builds, closest first.
    const atLeast = (a: InvestmentPath, b: InvestmentPath) =>
      !!a.newlyUnmet === !!b.newlyUnmet ? a.dps >= b.dps : !a.newlyUnmet
    if (
      cost > 1 &&
      lastBest.cost === cost - 1 &&
      !(evaluated[0] && atLeast(evaluated[0], lastBest))
    ) {
      const from = lastBest
      const steps = stepsUp(from)
        .map((state) => {
          const key = investmentStateKey(state)
          const seen = evaluated.find((p) => investmentStateKey(p) === key)
          return { state, key, rank: seen?.dps ?? estimate(state) ?? 0 }
        })
        .sort((a, b) => b.rank - a.rank || tie(a.key, b.key))
      for (let i = 0; i < steps.length; i += workers) {
        if (isCancelled()) return undefined
        const wave = steps.slice(i, i + workers)
        const results = await Promise.all(
          wave.map(({ state }) => evaluate(state, from))
        )
        if (isCancelled()) return undefined
        let reached = false
        for (const [j, { state, key }] of wave.entries()) {
          const ev = results[j]
          if (!ev) continue
          const path = toPath(state, cost, ev)
          const at = evaluated.findIndex((p) => investmentStateKey(p) === key)
          if (at >= 0 && !atLeast(path, evaluated[at])) continue
          if (at >= 0) evaluated[at] = path
          else evaluated.push(path)
          const known = byCost[cost].findIndex(
            (k) => investmentStateKey(k.state) === key
          )
          if (known >= 0) byCost[cost][known] = { state, ev }
          else byCost[cost].push({ state, ev })
          cache.set(key, ev)
          if (atLeast(path, from)) reached = true
        }
        evaluated.sort(byOrder)
        if (reached) break
      }
    }

    if (
      most !== Number.POSITIVE_INFINITY &&
      allocationCounts[cost + 1] > EXHAUSTIVE_ALLOCATIONS
    ) {
      const measured = new Set(evaluated.map(investmentStateKey))
      frontier = [
        ...evaluated.map((state) => ({
          state,
          key: investmentStateKey(state),
          guess: state.dps,
          newlyUnmet: !!state.newlyUnmet,
        })),
        ...pending
          .filter((c) => !measured.has(c.key))
          .map((c) => ({ ...c, newlyUnmet: false })),
      ]
        .sort(
          (a, b) =>
            Number(a.newlyUnmet) - Number(b.newlyUnmet) ||
            b.guess - a.guess ||
            tie(a.key, b.key)
        )
        .slice(0, BEAM)
        .map((c) => c.state)
    }

    coverage[cost] = {
      evaluated: evaluated.length,
      total: allocationCounts[cost],
    }
    const top = evaluated.slice(0, topK)
    byBudget[cost] = top
    if (top[0]) {
      bestByCost.push(top[0])
      lastBest = top[0]
    }
    if (onPartial && cost < budget && !isCancelled()) {
      onPartial({
        base: basePath,
        coverage: { ...coverage },
        byBudget: { ...byBudget },
        bestByCost: [...bestByCost],
        singles: {
          cons: { ...singleCons },
          sig: { ...singleSig },
        },
        maxBudget: cost,
      })
    }
  }

  return {
    base: basePath,
    coverage,
    byBudget,
    bestByCost,
    singles: { cons: singleCons, sig: singleSig },
    maxBudget: budget,
  }
}
