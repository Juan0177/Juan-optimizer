import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import { kqmOperations } from '@genshin-optimizer/gi/solver'

/**
 * Ceilings that add up over a build's slots. With v a formula's value at some centre and E a number
 * per row (a piece of a slot), every build is worth at most
 *
 *   v * (E[row of slot 1] * E[row of slot 2] * ...) ^ (1 / slots)
 *
 * - a sum of stats y: y <= v * e^((y - v) / v), so E = e^(slots * (what the row adds to y) / v)
 * - a product: the E multiplied
 * - a sum: the v added, the E averaged by their share of it (Hölder's inequality)
 * - the larger of several: each row's largest share; the smaller: any one of them
 *
 * The nearer a build is to the centre the tighter: at the centre it is the formula itself.
 */

const op = Object.fromEntries(kqmOperations.map((name, i) => [name, i]))
const READ = op['read']
const ADD = op['add']
const MUL = op['mul']
const MIN = op['min']
const MAX = op['max']
const THRESHOLD = op['threshold']
const RES = op['res']

/**
 * A part next to nothing at the centre is taken as this share of the most it can be, and one that
 * is less than nothing there high enough for no slot's exponent to pass this
 */
const LIFT = 0.05
const STEEPEST = 150

/** What a build picks one of */
export interface CeilingSlot {
  rows: readonly number[]
  /** Where the ceiling is taken: stats in the rows' columns, a row's own or some in between */
  center: Float64Array
}

/** The log of a formula is at most `base` plus the `gains` of the rows picked */
export interface Ceiling {
  base: number
  gains: Float64Array
  /** What it adds up to is the formula itself, not its log (a requirement: a sum of stats) */
  linear: boolean
}

export interface CeilingRows {
  /** Per row its stats: a column per stat the formulas read, then one per set bonus */
  stats: readonly Float64Array[]
  width: number
  /** The bonuses a row turns on (`undefined`: a piece) */
  bonuses: readonly (readonly number[] | undefined)[]
  /** Per instruction that asks for so many pieces of a set: its bonus */
  bonusOf: ReadonlyMap<number, number>
}

/** c + w * stats, no less than `floor` and no more than `cap` */
interface Line {
  c: number
  w: Float64Array
  /** c + w * stats at the centre, and between what builds have it */
  at: number
  from: number
  to: number
  floor: number
  cap: number
  rise?: { v: number; e: Float64Array }
}
/** What is known of a formula: the range of its value, and a ceiling (`v` at the centre) */
interface Form {
  v: number
  lo: number
  hi: number
  /** The ceiling is the value itself */
  exact: boolean
  /** `scale` times a line, or a rise; neither: a constant */
  line: Line | undefined
  scale: number
  e: Float64Array | undefined
}

/**
 * p X + (1 - p) Y in a sum: a hit that is a CRIT or not. In one ceiling: apart, the second part's
 * is far too high for less CRIT Rate than at the centre, once that is near 100%
 */
interface Chance {
  p: number
  /** X's and Y's products, by their factors */
  hits: number[][]
  misses: number[][]
  /** Y's with their 1 - p */
  apart: number[][]
}
interface Step {
  id: number
  operation: number
  args: readonly number[]
  chances?: Chance[]
}

const resistance = (x: number) =>
  x < 0 ? 1 - x / 2 : x >= 0.75 ? 1 / (x * 4 + 1) : 1 - x

/** The instructions the outputs need, their chances found */
function stepsOf(
  graph: KqmFormulaIR,
  bonusOf: ReadonlyMap<number, number>
): Step[] {
  const { ops, starts, args, constants, outputs } = graph
  const argsOf = (id: number) =>
    Array.from(args.subarray(starts[id], starts[id + 1]))
  /** Per c - c p, its p and c: 1 - p, and what it is multiplied by */
  const restOf = new Map<number, { p: number; by: number }>()
  for (let id = 0; id < ops.length; id++) {
    if (ops[id] !== ADD) continue
    const sum = argsOf(id)
    const by = sum.find((i) => i < 0 && constants[~i] > 0)
    const less = sum.find((i) => i >= 0 && ops[i] === MUL)
    if (sum.length !== 2 || by === undefined || less === undefined) continue
    const product = argsOf(less)
    const p = product.find((i) => i >= 0)
    if (
      product.length === 2 &&
      p !== undefined &&
      product.some((i) => i < 0 && constants[~i] === -constants[~by])
    )
      restOf.set(id, { p, by })
  }
  const chanceIds = new Set([...restOf.values()].map(({ p }) => p))
  const chancesOf = (id: number) => {
    const byP = new Map<number, Chance>()
    const inOne = new Map<number, number>()
    for (const i of argsOf(id)) {
      const factors = i >= 0 && ops[i] === MUL ? argsOf(i) : []
      const at = factors.findIndex((f) => chanceIds.has(f) || restOf.has(f))
      if (at < 0) continue
      const rest = restOf.get(factors[at])
      const p = rest?.p ?? factors[at]
      const chance = byP.get(p) ?? { p, hits: [], misses: [], apart: [] }
      byP.set(p, chance)
      const others = factors.filter((_, j) => j !== at)
      if (rest) {
        chance.misses.push([...others, rest.by])
        chance.apart.push(factors)
      } else chance.hits.push(others)
      inOne.set(i, p)
    }
    const chances = [...byP.values()].filter(
      (c) => c.hits.length && c.misses.length
    )
    if (!chances.length) return undefined
    const paired = new Set(chances.map((c) => c.p))
    return {
      chances,
      others: argsOf(id).filter((i) => !paired.has(inOne.get(i)!)),
    }
  }
  const steps = new Map<number, Step>()
  const need = [...outputs]
  while (need.length) {
    const id = need.pop()!
    if (id < 0 || steps.has(id)) continue
    const paired =
      ops[id] === ADD && !restOf.has(id) ? chancesOf(id) : undefined
    const step: Step = {
      id,
      operation: ops[id],
      args: paired?.others ?? argsOf(id),
      chances: paired?.chances,
    }
    steps.set(id, step)
    if (ops[id] === READ) continue
    // (a set's piece count is the bonus' own)
    need.push(...(bonusOf.has(id) ? step.args.slice(2) : step.args))
    for (const { p, hits, apart } of step.chances ?? [])
      need.push(p, ...hits.flat(), ...apart.flat())
  }
  return [...steps.values()].sort((a, b) => a.id - b.id)
}

/**
 * The ceilings of a graph's outputs (its damage, then its requirements) over the builds of some slots
 */
export function createCeilings(
  graph: KqmFormulaIR,
  { stats, width, bonuses, bonusOf }: CeilingRows
): (slots: readonly CeilingSlot[]) => Ceiling[] {
  const steps = stepsOf(graph, bonusOf)
  const read = [
    ...new Set(steps.filter((s) => s.operation === READ).map((s) => s.args[0])),
  ]
  /** The stats of the rows in play, by column */
  const columns = Array.from({ length: width }, (_, k) =>
    read.includes(k) ? new Float64Array(stats.length) : undefined
  )
  const arrays: Float64Array[] = []
  const forms: Form[] = []
  const constants = Array.from(graph.constants, (v) => constant(v))

  function constant(v: number, lo = v, hi = v): Form {
    const exact = lo === hi
    return {
      v: exact ? lo : v,
      lo,
      hi,
      exact,
      line: undefined,
      scale: 1,
      e: undefined,
    }
  }
  const rising = (
    v: number,
    e: Float64Array,
    lo: number,
    hi: number
  ): Form => ({ v, lo, hi, exact: false, line: undefined, scale: 1, e })

  return (slots) => {
    // (a slot with one row left adds nothing: its row is part of the centre)
    const open = slots.filter((s) => s.rows.length > 1)
    const count = open.reduce((n, s) => n + s.rows.length, 0)
    const power = Math.max(1, open.length)
    const center = slots.map((s) =>
      s.rows.length > 1 ? s.center : stats[s.rows[0]]
    )
    /** Per open slot: where its rows start, and the bonuses they turn on */
    const parts = open.map((s, i) => ({
      from: open.slice(0, i).reduce((n, { rows }) => n + rows.length, 0),
      to: open.slice(0, i + 1).reduce((n, { rows }) => n + rows.length, 0),
      center: s.center,
      turnsOn: bonuses[s.rows[0]] && s.rows.map((i) => bonuses[i]!),
    }))
    const at = new Float64Array(width)
    for (const own of center) for (let k = 0; k < width; k++) at[k] += own[k]
    const least = new Float64Array(width)
    const most = new Float64Array(width)
    for (const k of read) {
      const column = columns[k]!
      let j = 0
      for (const { rows } of slots) {
        let lo = Number.POSITIVE_INFINITY
        let hi = Number.NEGATIVE_INFINITY
        for (const i of rows) {
          const value = stats[i][k]
          if (rows.length > 1) column[j++] = value
          if (value < lo) lo = value
          if (value > hi) hi = value
        }
        least[k] += lo
        most[k] += hi
      }
    }
    /** The bonuses on whatever is picked */
    const fixedBonuses = slots.flatMap((s) =>
      s.rows.length > 1 ? [] : (bonuses[s.rows[0]] ?? [])
    )
    let used = 0
    const array = () => {
      if (used === arrays.length) arrays.push(new Float64Array(stats.length))
      return arrays[used++]
    }

    const span = (c: number, w: Float64Array): [number, number] => {
      let lo = c
      let hi = c
      for (const k of read) {
        if (w[k] > 0) {
          lo += w[k] * least[k]
          hi += w[k] * most[k]
        } else if (w[k] < 0) {
          lo += w[k] * most[k]
          hi += w[k] * least[k]
        }
      }
      for (const z of fixedBonuses) {
        lo += w[z]
        hi += w[z]
      }
      for (const { turnsOn } of parts) {
        if (!turnsOn) continue
        let less = Number.POSITIVE_INFINITY
        let more = Number.NEGATIVE_INFINITY
        for (const zs of turnsOn) {
          let sum = 0
          for (const z of zs) sum += w[z]
          if (sum < less) less = sum
          if (sum > more) more = sum
        }
        lo += less
        hi += more
      }
      return [lo, hi]
    }
    const lineOf = (
      c: number,
      w: Float64Array,
      floor = Number.NEGATIVE_INFINITY,
      cap = Number.POSITIVE_INFINITY
    ): Form => {
      const [lo, hi] = span(c, w)
      if (lo >= cap) return constant(cap)
      if (hi <= floor) return constant(floor)
      if (lo === hi) return constant(lo)
      let v = c
      for (let k = 0; k < width; k++) if (w[k]) v += w[k] * at[k]
      const between = (x: number) => Math.min(cap, Math.max(floor, x))
      return {
        v: between(v),
        lo: between(lo),
        hi: between(hi),
        exact: true,
        line: {
          c,
          w,
          at: v,
          from: lo,
          to: hi,
          floor: lo >= floor ? Number.NEGATIVE_INFINITY : floor,
          cap: hi <= cap ? Number.POSITIVE_INFINITY : cap,
        },
        scale: 1,
        e: undefined,
      }
    }
    /** A form's rise: v and E (`undefined`: the same for each row) */
    const riseOf = (x: Form): { v: number; e: Float64Array | undefined } => {
      const { line, scale } = x
      if (!line) return x
      if (!line.rise) line.rise = lineRise(line, x.hi / scale)
      return { v: line.rise.v * scale, e: line.rise.e }
    }
    /** `by` times how much more than the centre's part of its slot each row adds to w * stats */
    const moreThanCenter = (w: Float64Array, by: number) => {
      const more = array()
      for (const { from, to, center, turnsOn } of parts) {
        let own = 0
        for (let k = 0; k < width; k++) own += w[k] * center[k]
        more.fill(-by * own, from, to)
        if (turnsOn)
          for (let j = from; j < to; j++)
            for (const z of turnsOn[j - from]) more[j] += by * w[z]
        else
          for (const k of read) {
            if (!w[k]) continue
            const column = columns[k]!
            const each = by * w[k]
            for (let j = from; j < to; j++) more[j] += each * column[j]
          }
      }
      return more
    }
    const lineRise = (line: Line, hi: number) => {
      const { w, at, floor, cap } = line
      if (at >= cap) return { v: cap, e: array().fill(1, 0, count) }
      const v = Math.max(
        at,
        floor,
        LIFT * hi,
        (power * (line.to - line.from)) / STEEPEST
      )
      // (taken higher than it is: that much less for every row)
      const shift = (at - v) / v
      const e = moreThanCenter(w, power / v)
      for (let j = 0; j < count; j++) e[j] = Math.exp(e[j] + shift)
      if (floor > 0)
        for (let j = 0; j < count; j++) e[j] = Math.max(e[j], floor / v)
      return { v, e }
    }
    /** A line nowhere below `x`, a line or a constant: `c` and `by` times what `x`'s own adds */
    const lineAbove = ({ v, line, scale }: Form): { c: number; by: number } => {
      if (!line) return { c: v, by: 0 }
      if (line.at >= line.cap) return { c: line.cap * scale, by: 0 }
      if (line.floor === Number.NEGATIVE_INFINITY)
        return { c: line.c * scale, by: scale }
      const { from, to, floor } = line
      const by = ((to - floor) / (to - from)) * scale
      return { c: floor * scale + by * (line.c - from), by }
    }
    const scaled = (x: Form, by: number): Form => {
      if (by === 1) return x
      if (by === 0) return constant(0)
      const { v, lo, hi, exact, line, scale, e } = x
      if (by > 0)
        return {
          v: v * by,
          lo: lo * by,
          hi: hi * by,
          exact,
          line,
          scale: scale * by,
          e,
        }
      if (!exact || !line) return constant(lo * by, hi * by, lo * by)
      const k = scale * by
      return lineOf(
        line.c * k,
        line.w.map((y) => y * k),
        line.cap * k,
        line.floor * k
      )
    }
    const sumOf = (terms: readonly Form[]): Form => {
      let c = 0
      let lo = 0
      let hi = 0
      let exact = true
      const lines: Form[] = []
      const rises: Form[] = []
      for (const x of terms) {
        lo += x.lo
        hi += x.hi
        exact &&= x.exact
        if (x.e) rises.push(x)
        else if (x.line) lines.push(x)
        else c += x.v
      }
      if (exact && lines.length === 1) {
        const [{ line, scale }] = lines
        return lineOf(
          line!.c * scale + c,
          scale === 1 ? line!.w : line!.w.map((y) => y * scale),
          line!.floor * scale + c,
          line!.cap * scale + c
        )
      }
      if (lines.length) {
        const w = new Float64Array(width)
        for (const x of lines) {
          const line = x.line!
          const above = lineAbove(x)
          c += above.c
          exact &&=
            line.floor === Number.NEGATIVE_INFINITY &&
            line.cap === Number.POSITIVE_INFINITY
          for (let k = 0; k < width; k++) w[k] += line.w[k] * above.by
        }
        const line = lineOf(c, w)
        if (!rises.length)
          return {
            ...line,
            lo: exact ? Math.max(lo, line.lo) : lo,
            hi: Math.min(hi, line.hi),
            exact,
          }
        c = 0
        if (line.hi > 0) rises.push(line)
      }
      if (!rises.length) return constant(c, lo, hi)
      return averaged(rises, Math.max(0, c), lo, hi)
    }
    const averaged = (
      terms: readonly Form[],
      c: number,
      lo: number,
      hi: number
    ) => {
      const rises = terms.map(riseOf)
      const v = rises.reduce((sum, x) => sum + x.v, c)
      if (rises.length === 1 && !c && rises[0].e)
        return rising(v, rises[0].e, lo, hi)
      const e = array()
      e.fill(rises.reduce((sum, x) => (x.e ? sum : sum + x.v), c) / v, 0, count)
      for (const x of rises) {
        if (!x.e) continue
        const share = x.v / v
        const own = x.e
        for (let j = 0; j < count; j++) e[j] += share * own[j]
      }
      return rising(v, e, lo, hi)
    }
    const largest = (terms: readonly Form[]): Form => {
      let lo = Number.NEGATIVE_INFINITY
      let hi = Number.NEGATIVE_INFINITY
      for (const x of terms) {
        lo = Math.max(lo, x.lo)
        hi = Math.max(hi, x.hi)
      }
      return { ...higher(terms, hi), lo, hi, exact: lo === hi }
    }
    /** At least each of `terms` */
    const higher = (terms: readonly Form[], hi: number): Form => {
      if (!(hi > 0)) return constant(hi)
      const rises = terms.filter((x) => x.hi > 0).map(riseOf)
      const v = Math.max(...rises.map((x) => x.v))
      const e = array()
      e.fill(Math.max(0, ...rises.map((x) => (x.e ? 0 : x.v / v))), 0, count)
      for (const x of rises) {
        if (!x.e) continue
        const share = x.v / v
        const own = x.e
        for (let j = 0; j < count; j++) {
          const value = share * own[j]
          if (value > e[j] || Number.isNaN(value)) e[j] = value
        }
      }
      return rising(v, e, hi, hi)
    }
    const productOf = (factors: readonly number[]): Form => {
      let by = 1
      const moving: Form[] = []
      for (const i of factors) {
        const x = formOf(i)
        if (x.exact && !x.line) by *= x.v
        else moving.push(x)
      }
      if (!by || !moving.length) return constant(by)
      if (moving.length === 1) return scaled(moving[0], by)
      let lo = by
      let hi = by
      for (const x of moving) {
        const ends = [lo * x.lo, lo * x.hi, hi * x.lo, hi * x.hi]
        lo = Math.min(...ends)
        hi = Math.max(...ends)
      }
      // (the factors' ceilings multiply while no two can be negative together)
      if (by < 0 || moving.filter((x) => x.lo < 0).length > 1)
        return constant(hi, lo, hi)
      if (!(hi > 0) || moving.some((x) => !(x.hi > 0)))
        return constant(hi, lo, hi)
      const rises = moving.map(riseOf)
      const v = rises.reduce((product, x) => product * x.v, by)
      const own = rises.flatMap((x) => (x.e ? [x.e] : []))
      if (own.length < 2)
        return own.length ? rising(v, own[0], lo, hi) : constant(v, lo, hi)
      const e = array()
      const [first, second] = own
      for (let j = 0; j < count; j++) e[j] = first[j] * second[j]
      for (const more of own.slice(2))
        for (let j = 0; j < count; j++) e[j] *= more[j]
      return rising(v, e, lo, hi)
    }
    const chanceOf = ({ p, hits, misses, ...own }: Chance): Form[] => {
      const chance = formOf(p)
      const apart = () => [
        ...hits.map((x) => productOf([...x, p])),
        ...own.apart.map(productOf),
      ]
      const { line, scale } = chance
      if (
        !chance.exact ||
        !line ||
        line.floor !== Number.NEGATIVE_INFINITY ||
        chance.lo < 0 ||
        chance.hi > 1
      )
        return apart()
      const hit = sumOf(hits.map(productOf))
      const miss = sumOf(misses.map(productOf))
      if (!(hit.hi > 0) || !(miss.hi > 0)) return apart()
      const x = riseOf(hit)
      const y = riseOf(miss)
      if (!(x.v >= y.v)) return apart()
      // p X + (1 - p) Y = (Y + p (X - Y)) * (X's share of it, and Y's), by v: a line over p, times
      // an average whose weights are somewhere between those at the least and at the most p
      const v = y.v + chance.v * (x.v - y.v)
      const shareAt = (p: number) => (p * x.v) / (y.v + p * (x.v - y.v))
      const low = shareAt(chance.lo)
      const high = shareAt(chance.hi)
      const steep = (power * (x.v - y.v) * scale) / v
      const more =
        line.at < line.cap ? moreThanCenter(line.w, steep) : undefined
      const e = array()
      for (let j = 0; j < count; j++) {
        const a = x.e ? x.e[j] : 1
        const b = y.e ? y.e[j] : 1
        const average =
          a > b ? high * a + (1 - high) * b : low * a + (1 - low) * b
        e[j] = more ? average * Math.exp(more[j]) : average
      }
      return [
        rising(v, e, Math.min(hit.lo, miss.lo), Math.max(hit.hi, miss.hi)),
      ]
    }
    /** `pass` with a bonus on, `fail` without */
    const bonusForm = (z: number, pass: Form, fail: Form): Form => {
      const w = new Float64Array(width)
      w[z] = 1
      const on = lineOf(0, w)
      if (!on.line) return on.v ? pass : fail
      if (pass.exact && !pass.line && fail.exact && !fail.line) {
        w[z] = pass.v - fail.v
        return w[z] ? lineOf(fail.v, w) : fail
      }
      const lo = Math.min(pass.lo, fail.lo)
      const hi = Math.max(pass.hi, fail.hi)
      // (a bonus of the build at the centre: as a product it is tight there)
      if (
        on.v === 1 &&
        fail.hi === 0 &&
        fail.lo === 0 &&
        pass.lo >= 0 &&
        hi > 0
      ) {
        const { v, e: own } = riseOf(pass)
        const { e: turned } = riseOf(on)
        if (!own) return rising(v, turned!, lo, hi)
        const e = array()
        for (let j = 0; j < count; j++) e[j] = turned![j] * own[j]
        return rising(v, e, lo, hi)
      }
      w[z] = Math.max(0, pass.hi - fail.lo)
      const above = w[z] ? sumOf([fail, lineOf(0, w)]) : fail
      return { ...above, lo, hi: Math.min(hi, above.hi), exact: false }
    }
    const smallest = (terms: readonly Form[]): Form => {
      const lo = Math.min(...terms.map((x) => x.lo))
      const hi = Math.min(...terms.map((x) => x.hi))
      const lowest = terms.reduce((a, b) => (b.v < a.v ? b : a))
      return { ...lowest, lo, hi, exact: false }
    }
    /** The terms of a `min` or `max` that can be it (`beats`: whether one always is, over another) */
    const inPlay = (terms: Form[], beats: (x: Form, y: Form) => boolean) =>
      terms.filter(
        (x, i) =>
          !terms.some(
            (y, j) => j !== i && beats(y, x) && (j < i || !beats(x, y))
          )
      )
    /** A line and constants, as that line with a floor or a cap */
    const bounded = (terms: readonly Form[], least: boolean) => {
      const lines = terms.filter((x) => x.line)
      const [x] = lines
      if (lines.length !== 1 || !terms.every((y) => y.exact && !y.e))
        return undefined
      const end = terms
        .filter((y) => y !== x)
        .reduce(
          (a, y) => (least ? Math.max(a, y.v) : Math.min(a, y.v)),
          least ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY
        )
      const { c, w, floor, cap } = x.line!
      const own = x.scale === 1 ? w : w.map((y) => y * x.scale)
      return least
        ? lineOf(
            c * x.scale,
            own,
            Math.max(floor * x.scale, end),
            cap * x.scale
          )
        : lineOf(
            c * x.scale,
            own,
            floor * x.scale,
            Math.min(cap * x.scale, end)
          )
    }
    /** x / (x + c), by its slope at the centre */
    const fraction = (x: Form, others: readonly Form[]): Form => {
      const c = others.reduce((sum, y) => sum + y.lo, 0)
      const most = others.reduce((sum, y) => sum + y.hi, 0)
      const share = (u: number, c: number) => u / (u + c)
      if (!(c > 0) || !(x.lo >= 0)) return constant(Number.POSITIVE_INFINITY)
      const lo = share(x.lo, most)
      const hi = share(x.hi, c)
      if (x.exact && !x.line && c === most) return constant(hi)
      if (x.e || c !== most) return constant(hi, lo, hi)
      const steep = c / (x.v + c) ** 2
      const above = lineAbove(x)
      const from = share(x.v, c) + steep * (above.c - x.v)
      if (!x.line || !above.by) return constant(from, lo, hi)
      const line = lineOf(
        from,
        x.line.w.map((y) => y * above.by * steep)
      )
      return { ...line, lo, hi: Math.min(hi, line.hi), exact: false }
    }
    const formOf = (id: number) => (id < 0 ? constants[~id] : forms[id])
    const evaluate = ({ id, operation, args, chances }: Step): Form => {
      if (operation === READ) {
        const w = new Float64Array(width)
        w[args[0]] = 1
        return lineOf(0, w)
      }
      if (operation === MUL) return productOf(args)
      const bonus = bonusOf.get(id)
      if (bonus !== undefined)
        return bonusForm(bonus, formOf(args[2]), formOf(args[3]))
      const terms = args.map(formOf)
      if (operation === ADD)
        return sumOf(chances ? [...terms, ...chances.flatMap(chanceOf)] : terms)
      if (operation === MIN) {
        const left = inPlay(terms, (x, y) => x.hi <= y.lo)
        return left.length === 1
          ? left[0]
          : (bounded(left, false) ?? smallest(left))
      }
      if (operation === MAX) {
        const left = inPlay(terms, (x, y) => x.lo >= y.hi)
        return left.length === 1
          ? left[0]
          : (bounded(left, true) ?? largest(left))
      }
      if (operation === THRESHOLD) {
        const [value, from, pass, fail] = terms
        if (value.lo >= from.hi) return pass
        if (value.hi < from.lo) return fail
        const hi = Math.max(pass.hi, fail.hi)
        return {
          ...higher([pass, fail], hi),
          lo: Math.min(pass.lo, fail.lo),
          hi,
          exact: false,
        }
      }
      if (operation === RES) {
        const [{ lo, hi }] = terms
        return constant(resistance(lo), resistance(hi), resistance(lo))
      }
      return fraction(terms[0], terms.slice(1))
    }
    for (const step of steps) forms[step.id] = evaluate(step)

    return Array.from(graph.outputs, (id, output): Ceiling => {
      const x = formOf(id)
      const gains = new Float64Array(stats.length)
      const rows = open.flatMap((s) => s.rows)
      const { line } = x
      if (
        output &&
        x.exact &&
        line?.floor === Number.NEGATIVE_INFINITY &&
        line.cap === Number.POSITIVE_INFINITY
      ) {
        for (const i of rows)
          for (let k = 0; k < width; k++)
            if (line.w[k]) gains[i] += line.w[k] * x.scale * stats[i][k]
        const fixed = slots.reduce((sum, s) => {
          if (s.rows.length > 1) return sum
          for (let k = 0; k < width; k++)
            if (line.w[k]) sum += line.w[k] * x.scale * stats[s.rows[0]][k]
          return sum
        }, line.c * x.scale)
        return { base: fixed, gains, linear: true }
      }
      // (never above 0: no logarithm)
      if (!(x.hi > 0))
        return { base: Number.NEGATIVE_INFINITY, gains, linear: false }
      const { v, e } = riseOf(x)
      if (e)
        rows.forEach((i, j) => {
          const gain = Math.log(e[j]) / power
          gains[i] = Number.isNaN(gain) ? Number.POSITIVE_INFINITY : gain
        })
      return { base: Math.log(v), gains, linear: false }
    })
  }
}
