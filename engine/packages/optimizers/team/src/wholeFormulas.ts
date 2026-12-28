import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import {
  graphReading,
  kqmProblem,
  withSlopes,
} from '@genshin-optimizer/gi/solver'
import type { PlayLean } from './playLeans'
import { leanAt, leanSlopes } from './playLeans'

/** A member's stats that slopes are taken of: where each is, and a step of it */
type StatSteps = readonly (readonly [column: number, step: number])[]

/** The team's damage, then each of its requirements, by everyone's stats */
export interface WholeFormulas {
  valuesAt: (stats: Float64Array) => Float64Array
  /**
   * The values, then how each changes with a member's stats (its `StatSteps`', for one value after
   * the other): the same array each time
   */
  slopesAt: (stats: Float64Array, m: number) => Float64Array
}

/** Slopes taken by differences before a formula gets code of its own for them (as long to make) */
const DIFFERENCES = 60
/** ... over this part of a step, each way */
const PART = 0.5

/** Makes formulas over stats kept in `columns` (more may come), each with its slopes */
export function createWholeFormulas(
  columns: ReadonlyMap<string, number>,
  columnOf: (name: string) => number,
  steps: readonly StatSteps[]
) {
  const run = (graph: KqmFormulaIR) =>
    kqmProblem({ graph, nTerms: graph.outputs.length, mins: [], scales: [] })
      .valuesAt
  const reading = (graph: KqmFormulaIR) =>
    graphReading(graph, [...columns.keys()], columnOf)

  /** What the rotation itself gains by the builds' stats */
  let leans: readonly PlayLean[] = []
  const all = steps.flat().map(([column]) => column)
  const starts = steps.map((_, m) => steps.slice(0, m).flat().length)

  const make = (graph: KqmFormulaIR): WholeFormulas => {
    for (const name of graph.columns) columnOf(name)
    const own = run(reading(graph))
    const valuesAt = (stats: Float64Array) => {
      const values = own(stats)
      if (leans.length) values[0] *= Math.exp(leanAt(leans, stats))
      return values
    }

    const count = graph.outputs.length
    const into = steps.map(
      (list) => new Float64Array(count * (1 + list.length))
    )
    const byDifferences = (stats: Float64Array, m: number) => {
      const out = into[m]
      const width = steps[m].length
      out.set(valuesAt(stats))
      for (const [j, [column, whole]] of steps[m].entries()) {
        const step = whole * PART
        const at = stats[column]
        stats[column] = at + step
        const above = valuesAt(stats)
        for (let o = 0; o < count; o++) out[count + o * width + j] = above[o]
        stats[column] = at - step
        const below = valuesAt(stats)
        for (let o = 0; o < count; o++) {
          const place = count + o * width + j
          out[place] = (out[place] - below[o]) / (2 * step)
        }
        stats[column] = at
      }
      return out
    }
    let sloping: WholeFormulas['valuesAt'] | undefined
    const inOnePass = (stats: Float64Array, m: number) => {
      sloping ??= run(withSlopes(reading(graph), all))
      const values = sloping(stats)
      const out = into[m]
      const width = steps[m].length
      for (let o = 0; o < count; o++) {
        out[o] = values[o]
        const from = count + o * all.length + starts[m]
        for (let j = 0; j < width; j++)
          out[count + o * width + j] = values[from + j]
      }
      if (!leans.length) return out
      const damage = out[0]
      leanSlopes(leans, stats, (column, slope) => {
        const j = steps[m].findIndex(([k]) => k === column)
        if (j >= 0) out[count + j] += damage * slope
      })
      const times = Math.exp(leanAt(leans, stats))
      out[0] *= times
      for (let j = 0; j < width; j++) out[count + j] *= times
      return out
    }
    let left = DIFFERENCES
    return {
      valuesAt,
      slopesAt: (stats, m) =>
        left-- > 0 ? byDifferences(stats, m) : inOnePass(stats, m),
    }
  }
  const made = new WeakMap<KqmFormulaIR, WholeFormulas>()
  return {
    formulasOf: (graph: KqmFormulaIR) => {
      let formulas = made.get(graph)
      if (!formulas) made.set(graph, (formulas = make(graph)))
      return formulas
    },
    leanOn: (found: readonly PlayLean[]) => {
      leans = found
    },
  }
}
