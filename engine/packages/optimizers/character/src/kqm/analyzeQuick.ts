import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'
import { throughRes } from './statsRead.js'

/** A flat stat and the percent one that adds to the same total */
export const FLAT_PAIRS: readonly [SubstatKey, SubstatKey][] = [
  ['atk', 'atk_'],
  ['hp', 'hp_'],
  ['def', 'def_'],
]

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

const bitOf = (key: string) => {
  const i = (allSubstatKeys as readonly string[]).indexOf(key)
  return i < 0 ? 0 : 1 << i
}
const CR_BIT = bitOf('critRate_')
const CD_BIT = bitOf('critDMG_')
const CRIT = CR_BIT | CD_BIT
const PAIR_BITS = FLAT_PAIRS.map((pair) => pair.map(bitOf))
const PAIRED = PAIR_BITS.flat().reduce((all, bit) => all | bit, 0)

const READ = operations.indexOf('read')
const ADD = operations.indexOf('add')
const MUL = operations.indexOf('mul')
const MIN = operations.indexOf('min')
const MAX = operations.indexOf('max')
const THRESHOLD = operations.indexOf('threshold')
const FRACTION = operations.indexOf('sum_frac')

/**
 * How a step goes with the split of rolls between CRIT Rate and CRIT DMG, all the rest fixed: not
 * at all, as a sum that one of the two adds to, as one that CRIT Rate adds less and less to (up to
 * a cap), or bent downwards in some other way. (`OTHER`: not known to.)
 */
const NONE = 0
const RATE = 1
const CAPPED_RATE = 2
const DAMAGE = 3
const CONCAVE = 4
const OTHER = 5

const ABOUT_0 = -1e-12
/** A number at least another, but for rounding */
const reaches = (a: number, b: number) =>
  a >= b - 1e-12 * Math.max(1, Math.abs(b))

/** 0 times no limit is 0 here: a step that is always 0 */
const timesLimit = (a: number, b: number) => (a === 0 || b === 0 ? 0 : a * b)

/** A number, and steps with how much of each */
interface Sum {
  base: number
  parts: Map<number, number>
}

/** The least and the most that one more of each substat adds (by `allSubstatKeys`) */
interface Slopes {
  least: Float64Array
  most: Float64Array
}

/** A product: a number and the steps that change */
interface Factors {
  by: number
  of: number[]
}

/**
 * What a formula is proven to do for all stats of 0 or more, in one pass that lets nothing cancel
 * out: undefined where a stat might lower a result as far as this can tell (`analyzeFormula`
 * then goes through all its sums).
 */
export function analyzeQuickly(
  graph: KqmFormulaIR,
  nTerms: number,
  rollValue: readonly number[]
): KqmFormulaAnalysis | undefined {
  const { ops, starts, args, constants, outputs, columns } = graph
  if (!constants.every(Number.isFinite)) return undefined
  const n = ops.length
  /** The substats each step hangs on, may fall with and may rise with */
  const mask = new Int32Array(n)
  const falls = new Int32Array(n)
  const rises = new Int32Array(n)
  const lo = new Float64Array(n)
  const hi = new Float64Array(n)
  const shape = new Uint8Array(n)
  /** Sums and multiples of one step, and what takes a step away or may fall */
  const linear = new Uint8Array(n)
  const minus = new Uint8Array(n)
  /** The step that one always is, whatever else it goes by (-1: none) */
  const sameAs = new Int32Array(n).fill(-1)
  const sumsOf: (Sum | undefined)[] = []
  /** For a sum of HP, ATK or DEF: where its amounts of each flat and percent stat are (from 1) */
  const sums = new Int32Array(n)
  const amounts: number[] = []
  const bits = columns.map(bitOf)
  /** By pair: a roll of the percent stat adds more wherever the flat one counts (0: none does) */
  const dominated = FLAT_PAIRS.map(() => 0)

  const loOf = (id: number) => (id < 0 ? constants[~id] : lo[id])
  const hiOf = (id: number) => (id < 0 ? constants[~id] : hi[id])
  const isFixed = (id: number) =>
    id < 0 || (!mask[id] && lo[id] === hi[id] && Number.isFinite(lo[id]))
  const amountsAt = (i: number) => {
    if (!sums[i]) {
      sums[i] = amounts.length + 1
      for (let q = 0; q < FLAT_PAIRS.length * 2; q++) amounts.push(0)
    }
    return sums[i] - 1
  }
  /** A step that something other than a sum works with: how its flat and percent stats compare */
  const settle = (id: number) => {
    if (id < 0 || !sums[id]) return
    const at = sums[id] - 1
    FLAT_PAIRS.forEach(([flat, percent], q) => {
      const flatAmount = amounts[at + q * 2]
      if (!flatAmount) return
      const percentAmount = amounts[at + q * 2 + 1]
      const less =
        flatAmount > 0 &&
        percentAmount > 0 &&
        percentAmount * rollValue[allSubstatKeys.indexOf(percent)] >
          flatAmount * rollValue[allSubstatKeys.indexOf(flat)] * (1 + 1e-9)
      if (!less) dominated[q] = -1
      else if (!dominated[q]) dominated[q] = 1
    })
  }
  /** Adds `weight` times the step `id` to the sum `i` */
  const take = (i: number, id: number, weight: number) => {
    const up = weight > 0
    mask[i] |= mask[id]
    falls[i] |= up ? falls[id] : rises[id]
    rises[i] |= up ? rises[id] : falls[id]
    lo[i] += timesLimit(up ? lo[id] : hi[id], weight)
    hi[i] += timesLimit(up ? hi[id] : lo[id], weight)
    if (!up || minus[id]) minus[i] = 1
    const own = up || shape[id] === NONE ? shape[id] : OTHER
    const bent = shape[i]
    if (own === OTHER || bent === OTHER) shape[i] = OTHER
    else if (bent === NONE) shape[i] = own
    else if (own !== NONE && own !== bent)
      shape[i] =
        own <= CAPPED_RATE && bent <= CAPPED_RATE ? CAPPED_RATE : CONCAVE
    if (!sums[id]) return
    const from = sums[id] - 1
    const to = amountsAt(i)
    for (let q = 0; q < FLAT_PAIRS.length * 2; q++)
      amounts[to + q] += amounts[from + q] * weight
  }
  /** A sum's limits and shape once everything is in it */
  const added = (i: number) => {
    linear[i] = 1
    if (Number.isNaN(lo[i])) lo[i] = Number.NEGATIVE_INFINITY
    if (Number.isNaN(hi[i])) hi[i] = Number.POSITIVE_INFINITY
  }
  /** What a step comes down to as a sum: what cancels out is gone */
  const sumOf = (i: number): Sum => {
    const known = sumsOf[i]
    if (known) return known
    if (sameAs[i] >= 0) return (sumsOf[i] = sumOf(sameAs[i]))
    const own: Sum = { base: 0, parts: new Map() }
    sumsOf[i] = own
    if (!linear[i]) {
      own.parts.set(i, 1)
      return own
    }
    let factor = 1
    if (ops[i] === MUL)
      for (let j = starts[i]; j < starts[i + 1]; j++)
        if (isFixed(args[j])) factor *= loOf(args[j])
    for (let j = starts[i]; j < starts[i + 1]; j++) {
      const id = args[j]
      if (isFixed(id)) {
        if (ops[i] === ADD) own.base += loOf(id)
        continue
      }
      const { base, parts } = sumOf(id)
      own.base += base * factor
      for (const [part, weight] of parts) {
        const all = (own.parts.get(part) ?? 0) + weight * factor
        if (Math.abs(all) <= 1e-15) own.parts.delete(part)
        else own.parts.set(part, all)
      }
    }
    return own
  }
  const slopes: (Slopes | undefined)[] = []
  /** How much a step changes for one more of each substat, all the rest fixed */
  const slopesOf = (i: number): Slopes => {
    const known = slopes[i]
    if (known) return known
    const least = new Float64Array(allSubstatKeys.length)
    const most = new Float64Array(allSubstatKeys.length)
    slopes[i] = { least, most }
    const op = ops[i]
    // (a sum's least change is that of its parts; one of several steps changes by one of theirs)
    const isOneOf =
      op === MIN || op === MAX || (op === THRESHOLD && linear[i] === 0)
    if (op === READ) {
      const q = 31 - Math.clz32(mask[i])
      if (mask[i]) least[q] = most[q] = 1
    } else if (linear[i])
      for (const [part, weight] of sumOf(i).parts) {
        const of = slopesOf(part)
        for (let q = 0; q < least.length; q++) {
          least[q] += timesLimit((weight > 0 ? of.least : of.most)[q], weight)
          most[q] += timesLimit((weight > 0 ? of.most : of.least)[q], weight)
        }
      }
    else if (isOneOf && !(op === THRESHOLD && goesByStats(i)))
      for (
        let j = starts[i] + (op === THRESHOLD ? 2 : 0);
        j < starts[i + 1];
        j++
      ) {
        if (args[j] < 0) continue
        const of = slopesOf(args[j])
        for (let q = 0; q < least.length; q++) {
          least[q] = Math.min(least[q], of.least[q])
          most[q] = Math.max(most[q], of.most[q])
        }
      }
    else {
      least.fill(Number.NEGATIVE_INFINITY)
      most.fill(Number.POSITIVE_INFINITY)
    }
    for (let q = 0; q < least.length; q++) {
      if (!(falls[i] & (1 << q))) least[q] = Math.max(0, least[q])
      if (!(rises[i] & (1 << q))) most[q] = Math.min(0, most[q])
    }
    return slopes[i]!
  }
  const goesByStats = (i: number) =>
    [args[starts[i]], args[starts[i] + 1]].some((id) => id >= 0 && mask[id])
  /**
   * Which of the stats that some of a sum's parts fall with it never falls with itself: a share of
   * a stat that is taken away again (a buff by the team's highest EM, before and after) is less
   * than the stat
   */
  const neverFalls = (parts: ReadonlyMap<number, number>, may: number) => {
    let proven = 0
    for (let q = 0; q < allSubstatKeys.length; q++) {
      if (!(may & (1 << q))) continue
      let least = 0
      for (const [part, weight] of parts) {
        const of = slopesOf(part)
        least += timesLimit((weight > 0 ? of.least : of.most)[q], weight)
      }
      if (least >= 0) proven |= 1 << q
    }
    return proven
  }
  const factors: (Factors | undefined)[] = []
  /** What a step multiplies, down to the steps that are no product themselves */
  const factorsOf = (i: number): Factors => {
    const known = factors[i]
    if (known) return known
    const own: Factors = { by: 1, of: [] }
    factors[i] = own
    const more = (id: number, weight: number) => {
      const { by, of } = factorsOf(id)
      own.by *= by * weight
      own.of.push(...of)
    }
    if (ops[i] === MUL)
      for (let j = starts[i]; j < starts[i + 1]; j++)
        if (isFixed(args[j])) own.by *= loOf(args[j])
        else more(args[j], 1)
    else {
      const { base, parts } = sumOf(i)
      const [only] = parts
      if (linear[i] && !base && parts.size === 1) more(only[0], only[1])
      else own.of.push(i)
    }
    return own
  }
  const compared = new Map<number, boolean>()
  /** Whether a step is proven never to be under another */
  const atLeast = (a: number, b: number): boolean => {
    if (a === b || reaches(loOf(a), hiOf(b))) return true
    if (a < 0 || b < 0) return false
    const key = a * n + b
    let is = compared.get(key)
    if (is === undefined) {
      is = !!compare(a, b)
      compared.set(key, is)
    }
    return is
  }
  const compare = (a: number, b: number) => {
    const own = [...args.subarray(starts[a], starts[a + 1])]
    const others = [...args.subarray(starts[b], starts[b + 1])]
    if (ops[a] === ops[b]) {
      if (ops[a] === ADD)
        return matchAll(own, others)?.every((id) => loOf(id) >= ABOUT_0)
      if (ops[a] === MAX)
        return others.every((y) => own.some((x) => atLeast(x, y)))
      if (ops[a] === MIN)
        return own.every((x) => others.some((y) => atLeast(x, y)))
      if (ops[a] === MUL && productAtLeast(own, others)) return true
    }
    if (ops[a] !== MUL) return false
    const [{ by, of }, other] = [factorsOf(a), factorsOf(b)]
    return reaches(by, other.by) && productAtLeast(of, other.of)
  }
  /**
   * The steps left of `own` once each of `others` has one at least as high (the same one, if it is
   * there): undefined where one has none
   */
  const matchAll = (own: readonly number[], others: readonly number[]) => {
    const left = [...own]
    const matched = (is: (x: number) => boolean) => {
      const at = left.findIndex(is)
      if (at >= 0) left.splice(at, 1)
      return at >= 0
    }
    return others
      .filter((y) => !matched((x) => x === y))
      .every((y) => matched((x) => atLeast(x, y)))
      ? left
      : undefined
  }
  /** Factor by factor (none under 0): one more has to be 1 or more */
  const productAtLeast = (own: number[], others: number[]) =>
    [...own, ...others].every((id) => loOf(id) >= ABOUT_0) &&
    !!matchAll(own, others)?.every((id) => reaches(loOf(id), 1))
  /** `times * p`, or `times * (1 - p)` (`less`), of a step `p` that never falls, from 0 to 1 */
  const chanceOf = (id: number) => {
    const { base, parts } = sumOf(id)
    if (parts.size !== 1) return undefined
    const [[p, weight]] = parts
    if (falls[p] || !(lo[p] >= ABOUT_0 && reaches(1, hi[p]))) return undefined
    if (weight > 0) return base ? undefined : { p, times: weight }
    return reaches(base, -weight) && reaches(-weight, base)
      ? { p, times: -weight, less: true }
      : undefined
  }
  /**
   * Takes the blends `(1 - p) * B + p * A` out of a sum's parts and adds them to the sum: with `A`
   * at least `B` such a blend never falls as `p` rises (a hit that crits or not, where the damage
   * goes by how it ranks among others)
   */
  const takeBlends = (i: number, own: Map<number, number>) => {
    /** By `p`: what comes with it, and how much of it */
    const withIt = new Map<number, { id: number; by: number; of: number[] }[]>()
    const without: { id: number; p: number; by: number; of: number[] }[] = []
    for (const [id, weight] of own) {
      if (weight < 0 && !falls[id] && lo[id] >= ABOUT_0 && reaches(1, hi[id]))
        without.push({ id, p: id, by: -weight, of: [] })
      if (weight < 0 || linear[id] || ops[id] !== MUL) continue
      const { by, of } = factorsOf(id)
      if (by < 0) continue
      of.forEach((factor, k) => {
        const chance = chanceOf(factor)
        if (!chance) return
        const { p, times, less } = chance
        const part = {
          id,
          by: weight * by * times,
          of: of.filter((_, q) => q !== k),
        }
        if (less) without.push({ ...part, p })
        else withIt.set(p, [...(withIt.get(p) ?? []), part])
      })
    }
    for (const { id, p, by, of } of without) {
      const most = withIt.get(p)?.find((part) => {
        if (!own.has(part.id) || part.id === id) return false
        // (`-p * B` alone: what comes with `p` has to be worth `B`)
        if (!of.length) return part.by * leastOf(part.of) >= by
        return (
          reaches(part.by, by) &&
          reaches(by, part.by) &&
          productAtLeast(part.of, of)
        )
      })
      if (!most || !own.has(id)) continue
      own.delete(id)
      own.delete(most.id)
      let on = mask[p]
      for (const step of [...of, ...most.of]) {
        on |= mask[step]
        falls[i] |= falls[step]
        rises[i] |= rises[step]
      }
      rises[i] |= mask[p]
      mask[i] |= on
      if (on & CRIT) shape[i] = OTHER
      if (of.length) lo[i] += timesLimit(leastOf(of), by)
      hi[i] += timesLimit(
        most.of.reduce((all, step) => timesLimit(all, hiOf(step)), 1),
        most.by
      )
    }
  }
  const leastOf = (steps: readonly number[]) =>
    steps.reduce((all, step) => all * Math.max(0, loOf(step)), 1)
  const fixed = (i: number, value: number) => {
    lo[i] = value
    hi[i] = value
  }
  /** `i` is one of these, whichever: `id` is a constant or a step */
  const same = (i: number, id: number) => {
    if (id < 0) return fixed(i, constants[~id])
    sameAs[i] = id
    take(i, id, 1)
    added(i)
  }

  for (let i = 0; i < n; i++) {
    const op = ops[i]
    const start = starts[i]
    const end = starts[i + 1]
    const first = args[start]
    if (op === READ) {
      const bit = bits[first]
      mask[i] = bit
      rises[i] = bit
      hi[i] = Number.POSITIVE_INFINITY
      shape[i] = bit === CR_BIT ? RATE : bit === CD_BIT ? DAMAGE : NONE
      if (bit & PAIRED)
        PAIR_BITS.forEach(([flat, percent], q) => {
          if (bit === flat) amounts[amountsAt(i) + q * 2] = 1
          else if (bit === percent) amounts[amountsAt(i) + q * 2 + 1] = 1
        })
      continue
    }
    if (op === ADD) {
      let taken = 0
      for (let j = start; j < end; j++)
        if (args[j] >= 0) taken |= minus[args[j]]
      if (taken) {
        linear[i] = 1
        const { base, parts } = sumOf(i)
        const own = new Map(parts)
        lo[i] = base
        hi[i] = base
        takeBlends(i, own)
        const before = falls[i]
        for (const [id, weight] of own) take(i, id, weight)
        const may = falls[i] & ~before
        if (may) falls[i] &= ~neverFalls(own, may)
      } else
        for (let j = start; j < end; j++) {
          const id = args[j]
          if (id >= 0) take(i, id, 1)
          else {
            lo[i] += constants[~id]
            hi[i] += constants[~id]
          }
        }
      added(i)
      continue
    }
    if (op === MUL) {
      let factor = 1
      let only = -1
      let changing = 0
      for (let j = start; j < end; j++) {
        const id = args[j]
        if (isFixed(id)) factor *= loOf(id)
        else {
          only = id
          changing++
        }
      }
      if (!changing || factor === 0) {
        fixed(i, factor)
        continue
      }
      if (changing === 1) {
        take(i, only, factor)
        added(i)
        continue
      }
      let never = factor < 0
      let least = factor
      let most = factor
      const kinds = [0, 0, 0, 0, 0, 0]
      for (let j = start; j < end; j++) {
        const id = args[j]
        if (isFixed(id)) continue
        settle(id)
        mask[i] |= mask[id]
        falls[i] |= falls[id]
        rises[i] |= rises[id]
        kinds[shape[id]]++
        if (!(lo[id] >= ABOUT_0)) never = true
        least = timesLimit(least, Math.max(0, lo[id]))
        most = timesLimit(most, hi[id])
      }
      if (never) {
        falls[i] = mask[i]
        rises[i] = mask[i]
        lo[i] = Number.NEGATIVE_INFINITY
        hi[i] = Number.POSITIVE_INFINITY
        shape[i] = mask[i] & CRIT ? OTHER : NONE
        continue
      }
      lo[i] = least
      hi[i] = most
      if (falls[i]) minus[i] = 1
      const rates = kinds[RATE] + kinds[CAPPED_RATE]
      const damages = kinds[DAMAGE]
      const others = kinds[CONCAVE]
      shape[i] =
        kinds[OTHER] || rates > 1 || damages > 1 || others > 1
          ? OTHER
          : others
            ? rates || damages
              ? OTHER
              : CONCAVE
            : rates && damages
              ? CONCAVE
              : damages
                ? DAMAGE
                : kinds[CAPPED_RATE]
                  ? CAPPED_RATE
                  : kinds[RATE]
                    ? RATE
                    : NONE
      continue
    }
    if (op === MIN || op === MAX) {
      const least = op === MIN
      const none = least ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY
      const pick = least ? Math.min : Math.max
      let limit = none
      for (let j = start; j < end; j++)
        if (isFixed(args[j])) limit = pick(limit, loOf(args[j]))
      let only = -1
      let changing = 0
      let below = none
      let above = none
      let rate = true
      for (let j = start; j < end; j++) {
        const id = args[j]
        // (what is never under a cap, or never over a floor, does not count)
        if (isFixed(id) || (least ? lo[id] >= limit : hi[id] <= limit)) continue
        if (id !== only) changing++
        only = id
        below = pick(below, lo[id])
        above = pick(above, hi[id])
        mask[i] |= mask[id]
        falls[i] |= falls[id]
        rises[i] |= rises[id]
        if (shape[id] > CAPPED_RATE) rate = false
      }
      if (!changing) {
        fixed(i, limit)
        continue
      }
      if (changing === 1 && (least ? hi[only] <= limit : lo[only] >= limit)) {
        same(i, only)
        continue
      }
      for (let j = start; j < end; j++) settle(args[j])
      lo[i] = pick(limit, below)
      hi[i] = pick(limit, above)
      shape[i] = !(mask[i] & CRIT)
        ? NONE
        : least && rate && lo[i] >= ABOUT_0
          ? CAPPED_RATE
          : OTHER
      continue
    }
    if (op === THRESHOLD) {
      const [needed, met, not] = [
        args[start + 1],
        args[start + 2],
        args[start + 3],
      ]
      if (isFixed(first) && isFixed(needed)) {
        same(i, loOf(first) >= loOf(needed) ? met : not)
        continue
      }
      let on = 0
      for (let j = start; j < end; j++) {
        const id = args[j]
        settle(id)
        if (id < 0) continue
        mask[i] |= mask[id]
        falls[i] |= falls[id]
        rises[i] |= rises[id]
        if (j < start + 2) on |= mask[id]
      }
      // (with what it goes by fixed it is one of the two; else more of that has to be better)
      if (on && !(isFixed(needed) && loOf(met) >= hiOf(not))) {
        falls[i] = mask[i]
        rises[i] = mask[i]
      }
      lo[i] = Math.min(loOf(met), loOf(not))
      hi[i] = Math.max(hiOf(met), hiOf(not))
      shape[i] = mask[i] & CRIT ? OTHER : NONE
      continue
    }
    if (op === FRACTION) {
      const other = args[start + 1]
      if (isFixed(first) && isFixed(other)) {
        fixed(i, loOf(first) / (loOf(first) + loOf(other)))
        continue
      }
      settle(first)
      settle(other)
      if (first >= 0) mask[i] = mask[first]
      if (other >= 0) mask[i] |= mask[other]
      shape[i] = mask[i] & CRIT ? OTHER : NONE
      if (!(loOf(first) >= ABOUT_0 && loOf(other) > 0)) {
        falls[i] = mask[i]
        rises[i] = mask[i]
        lo[i] = Number.NEGATIVE_INFINITY
        hi[i] = Number.POSITIVE_INFINITY
        continue
      }
      falls[i] = (first < 0 ? 0 : falls[first]) | (other < 0 ? 0 : rises[other])
      rises[i] = (first < 0 ? 0 : rises[first]) | (other < 0 ? 0 : falls[other])
      const least = Math.max(0, loOf(first))
      lo[i] =
        hiOf(other) === Number.POSITIVE_INFINITY
          ? 0
          : least / (least + hiOf(other))
      hi[i] =
        hiOf(first) === Number.POSITIVE_INFINITY
          ? 1
          : hiOf(first) / (hiOf(first) + loOf(other))
      continue
    }
    // (RES: less damage the more of it)
    if (isFixed(first)) {
      fixed(i, throughRes(loOf(first)))
      continue
    }
    settle(first)
    mask[i] = mask[first]
    falls[i] = rises[first]
    rises[i] = falls[first]
    lo[i] = hi[first] === Number.POSITIVE_INFINITY ? 0 : throughRes(hi[first])
    hi[i] =
      lo[first] === Number.NEGATIVE_INFINITY
        ? Number.POSITIVE_INFINITY
        : throughRes(lo[first])
    shape[i] = mask[i] & CRIT ? OTHER : NONE
  }

  let damageMask = 0
  let constraintMask = 0
  let critConcave = true
  for (let j = 0; j < outputs.length; j++) {
    const id = outputs[j]
    if (id < 0) continue
    if (falls[id]) return undefined
    settle(id)
    if (j < nTerms) {
      damageMask |= mask[id]
      if (shape[id] === OTHER) critConcave = false
    } else constraintMask |= mask[id]
  }
  if (constraintMask & CRIT) critConcave = false
  const flatDominatedBy: KqmFormulaAnalysis['flatDominatedBy'] = {}
  FLAT_PAIRS.forEach(([flat, percent], q) => {
    const [flatBit, percentBit] = PAIR_BITS[q]
    if (
      dominated[q] > 0 &&
      damageMask & flatBit &&
      damageMask & percentBit &&
      !(constraintMask & flatBit)
    )
      flatDominatedBy[flat] = percent
  })
  return {
    damageMask,
    constraintMask,
    nonMonoMask: 0,
    monotone: true,
    flatDominatedBy,
    critConcave,
  }
}
