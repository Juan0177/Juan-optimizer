import type { Slope } from './searchBounds'
import { formulasOf } from './searchFormulas'
import { readPieces } from './searchPieces'
import type { PreparedProblem, Scored, SearchProblem } from './searchProblem'
import { missOf } from './searchProblem'
import type { SetPlan } from './setPlans'
import { allSlots } from './setPlans'

const NONE = Number.NEGATIVE_INFINITY
/** A stat's slope is taken over this share of the most a piece gives */
const STEP = 0.15
/** Of the damage no piece changes, what is left out of the logarithm (all of it could leave 0) */
const FIXED_SHARE = 0.999

/** A search's formulas on its pieces: what builds are worth, and set plans at some stats */
export function createSearchStats(problem: SearchProblem | PreparedProblem) {
  const formulas =
    'formulas' in problem ? problem.formulas : formulasOf(problem)
  const { bare, columnOf, mins, valuesAt } = formulas
  const read = readPieces(problem, columnOf)
  const { pieces, from, setKeys, sets, live, stats } = read
  const count = pieces.length
  const width = live.length
  const needs = mins.length
  /** What each requirement is counted as a share of */
  const scales = mins.map((min) => Math.max(Math.abs(min), 1))
  const setColumns = setKeys.map(columnOf)
  // (the damage no piece changes, a support's teammates': a constant next to a product is not
  // concave once in a logarithm)
  const fixed = Math.max(0, formulas.fixed) * FIXED_SHARE
  const log = (damage: number) =>
    damage > fixed ? Math.log(damage - fixed) : NONE

  const steps = new Float64Array(width)
  /** The stats of the average piece in each slot */
  const average = new Float64Array(width)
  /** The most of each stat the slots can give: no build has more of any */
  const fullest = new Float64Array(width)
  /** Per stat, a build with the most of it */
  const fullestIn = Array.from({ length: width }, () => [...allSlots])
  for (let j = 0; j < width; j++) {
    const at = j * count
    let largest = 0
    for (const s of allSlots) {
      let most = NONE
      let total = 0
      for (let i = from[s]; i < from[s + 1]; i++) {
        const value = stats[at + i]
        largest = Math.max(largest, Math.abs(value))
        total += value
        if (value > most) {
          most = value
          fullestIn[j][s] = i
        }
      }
      average[j] += total / (from[s + 1] - from[s])
      fullest[j] += most
    }
    steps[j] = largest * STEP
  }

  /** The stats of a build's pieces */
  const sum = (build: readonly number[], total = new Float64Array(width)) => {
    total.fill(0)
    for (const i of build)
      for (let j = 0, at = i; j < width; j++, at += count) total[j] += stats[at]
    return total
  }
  /** What the formulas read: the stats given, and the pieces of each set */
  const point = bare.slice()
  const give = (total: Float64Array) => {
    point.set(bare)
    for (let j = 0; j < width; j++) point[live[j]] = total[j]
  }
  const wear = (set: number, n: number) => {
    if (set >= 0 && setColumns[set] >= 0) point[setColumns[set]] += n
  }
  const given = new Float64Array(width)
  const score = (build: readonly number[]): Scored => {
    give(sum(build, given))
    for (const i of build) wear(sets[i], 1)
    const values = valuesAt(point)
    let miss = 0
    for (let c = 0; c < needs; c++) miss += missOf(values[c + 1], mins[c])
    return { value: values[0], miss }
  }
  /** The formulas at `total` with a plan's set bonuses (the same array each time) */
  const stand = (total: Float64Array, { a, n, b }: SetPlan) => {
    give(total)
    wear(a, n)
    wear(b, 2)
    return valuesAt(point)
  }
  /** The set bonuses a build has */
  const planOf = (build: readonly number[]): SetPlan => {
    const counts = new Map<number, number>()
    for (const i of build)
      if (sets[i] >= 0) counts.set(sets[i], (counts.get(sets[i]) ?? 0) + 1)
    const [first, second] = [...counts]
      .filter(([, n]) => n >= 2)
      .sort(([, x], [, y]) => y - x)
    return first?.[1] >= 4
      ? { a: first[0], n: 4, b: -1 }
      : { a: first?.[0] ?? -1, n: first ? 2 : 0, b: second?.[0] ?? -1 }
  }

  const slopes = new Float64Array(width)
  const needSlopes = mins.map(() => new Float64Array(width))
  /** What each piece adds by the slopes of its stats */
  const gainsBy = (own: Float64Array) => {
    const gains = new Float64Array(count)
    for (let j = 0; j < width; j++) {
      const slope = own[j]
      if (!slope) continue
      const at = j * count
      for (let i = 0; i < count; i++) gains[i] += slope * stats[at + i]
    }
    return gains
  }
  /**
   * The slope of the log damage and of the requirements at `total`, with a plan's set bonuses
   * (`undefined`: no damage there)
   */
  const slopeAt = (total: Float64Array, plan: SetPlan): Slope | undefined => {
    const here = stand(total, plan).slice()
    const logHere = log(here[0])
    if (!Number.isFinite(logHere)) return undefined
    let base = logHere
    const spare = Float64Array.from(
      mins,
      (min, c) => (here[c + 1] - min) / scales[c]
    )
    for (let j = 0; j < width; j++) {
      const k = live[j]
      const at = total[j]
      const step = steps[j]
      point[k] = at + step
      const above = valuesAt(point)
      let rise = log(above[0])
      for (let c = 0; c < needs; c++) needSlopes[c][j] = above[c + 1]
      // (both ways, unless the build has less of the stat than the step)
      const both = at >= step
      point[k] = at - step
      const below = both ? valuesAt(point) : here
      rise -= both ? log(below[0]) : logHere
      point[k] = at
      const span = both ? 2 * step : step
      slopes[j] = Number.isFinite(rise) ? rise / span : 0
      base -= slopes[j] * at
      for (let c = 0; c < needs; c++) {
        const own = (needSlopes[c][j] - below[c + 1]) / (span * scales[c])
        needSlopes[c][j] = own
        spare[c] -= own * at
      }
    }
    return {
      base,
      byStat: slopes.slice(),
      gains: gainsBy(slopes),
      spare,
      needGains: needSlopes.map(gainsBy),
      isFlat: slopes.every((slope) => !slope),
    }
  }

  return {
    areSums: formulas.areSums,
    average,
    columnOf,
    fullest,
    fullestIn,
    log,
    mins,
    needs,
    planOf,
    read,
    scales,
    score,
    setColumns,
    slopeAt,
    stand,
    sum,
  }
}

export type SearchStats = ReturnType<typeof createSearchStats>
