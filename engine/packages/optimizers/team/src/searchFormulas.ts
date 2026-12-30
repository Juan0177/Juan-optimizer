import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import {
  compiledValues,
  graphValues,
  kqmFormulaIR,
  kqmOperations,
} from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { SearchProblem } from './searchProblem'
import { SET_KEYS } from './setRules'
import type { WholeFormula } from './teamFormulas'

/** A member's damage and requirements, as the fast search reads them */
export interface SearchFormulas {
  /** Where a stat of the pieces is read (-1: nowhere) */
  columnOf: (stat: string) => number
  /** The stats read that are no piece's: a piece's are added to these */
  bare: Float64Array
  /** The damage, then each requirement: the same array each time */
  valuesAt: (stats: Float64Array) => Float64Array
  /** What each requirement asks for */
  mins: readonly number[]
  /**
   * Whether each of them is a sum of stats and set bonuses, so that its slope anywhere says all about
   * it (absent: not looked at)
   */
  areSums?: () => boolean
  /** The part of the damage no piece changes */
  fixed: number
}

const [READ, ADD, MUL] = kqmOperations.keys()

function compile(graph: KqmFormulaIR) {
  const columns = new Map(graph.columns.map((stat, column) => [stat, column]))
  return {
    columnOf: (stat: string) => columns.get(stat) ?? -1,
    valuesAt: compiledValues(graph),
  }
}

/**
 * The part of a graph's first output that stays when only the steps of `moves` change: products of
 * steps, which add up to it
 */
function fixedProducts(
  { ops, starts, args, outputs }: KqmFormulaIR,
  moves: (step: number) => boolean
) {
  const products: number[][] = []
  /** Adds what stays of `step`, times the steps of `still` */
  const find = (step: number, still: readonly number[]) => {
    if (!moves(step)) {
      products.push([step, ...still])
      return
    }
    const end = starts[step + 1]
    if (ops[step] === ADD)
      for (let i = starts[step]; i < end; i++) find(args[i], still)
    if (ops[step] !== MUL) return
    let moving: number | undefined
    for (let i = starts[step]; i < end; i++)
      if (moves(args[i])) {
        if (moving !== undefined) return
        moving = args[i]
      }
    if (moving === undefined) return
    const others = args.subarray(starts[step], end)
    find(moving, [...still, ...others.filter((step) => !moves(step))])
  }
  find(outputs[0], [])
  return products
}
/** What products of steps add up to (`amountOf` a step, the `i`-th of them all) */
function sumOf(
  products: readonly (readonly number[])[],
  amountOf: (step: number, i: number) => number
) {
  let sum = 0
  let i = 0
  for (const steps of products) {
    let product = 1
    for (const step of steps) product *= amountOf(step, i++)
    sum += product
  }
  return sum
}

/** What a step hangs on: nothing, sets, a sum of stats (each at a fixed amount) and sets, or more */
const FIXED = 0
const OF_SETS = 1
const SUM = 2
const MORE = 3
/** Whether a graph's outputs after the first are sums of stats and of what the sets give */
function areSums({ ops, starts, args, columns, outputs }: KqmFormulaIR) {
  const kinds = new Uint8Array(ops.length)
  const kindOf = (step: number) => (step < 0 ? FIXED : kinds[step])
  for (let step = 0; step < ops.length; step++) {
    const from = starts[step]
    if (ops[step] === READ) {
      kinds[step] = SET_KEYS.has(columns[args[from]]) ? OF_SETS : SUM
      continue
    }
    let most = FIXED
    let moving = 0
    for (let i = from; i < starts[step + 1]; i++) {
      const kind = kindOf(args[i])
      most = Math.max(most, kind)
      if (kind) moving++
    }
    const staysSum = ops[step] === ADD || (ops[step] === MUL && moving === 1)
    kinds[step] = most === SUM && !staysSum ? MORE : most
  }
  return outputs.every((step, o) => !o || kindOf(step) <= SUM)
}

type Formulas = Pick<SearchProblem, 'objective' | 'constraints'>

/** Problems' graphs, by their damage */
const graphs = new WeakMap<
  OptNode,
  { values: readonly OptNode[]; graph: KqmFormulaIR }
>()
/** Keeps the graph of a problem's damage and requirements: from its nodes it takes far longer to read */
export function keepGraph(
  { objective, constraints }: Formulas,
  graph: KqmFormulaIR
) {
  graphs.set(objective, { values: constraints.map((c) => c.value), graph })
}
function graphOf(problem: Formulas): KqmFormulaIR {
  const { objective, constraints } = problem
  const kept = graphs.get(objective)
  if (
    kept?.values.length === constraints.length &&
    kept.values.every((value, i) => value === constraints[i].value)
  )
    return kept.graph
  const graph = kqmFormulaIR([objective, ...constraints.map((c) => c.value)])
  keepGraph(problem, graph)
  return graph
}

export function formulasOf(problem: Formulas): SearchFormulas {
  const graph = graphOf(problem)
  const { constants, columns } = graph
  return {
    ...compile(graph),
    bare: new Float64Array(columns.length),
    mins: problem.constraints.map((c) => c.min),
    areSums: () => areSums(graph),
    // (every step that is no constant hangs on the pieces)
    fixed: sumOf(
      fixedProducts(graph, (step) => step >= 0),
      (step) => constants[~step]
    ),
  }
}

/** What hangs on one member's stats in a whole team's graph */
function partOf(graph: KqmFormulaIR, characterKey: CharacterKey) {
  const { ops, starts, args, columns, outputs } = graph
  const own = columns.map((name) => name.startsWith(`${characterKey}|`))
  const changes = new Uint8Array(ops.length)
  for (let step = 0; step < ops.length; step++) {
    if (ops[step] === READ) {
      changes[step] = own[args[starts[step]]] ? 1 : 0
      continue
    }
    for (let i = starts[step]; i < starts[step + 1] && !changes[step]; i++)
      if (args[i] >= 0) changes[step] = changes[args[i]]
  }
  const moves = (step: number) => step >= 0 && !!changes[step]
  const fixed = fixedProducts(graph, moves)
  const fixedAt = graphValues(graph, Int32Array.from(fixed.flat()))
  return {
    /** The requirements its pieces change, by their place among the outputs */
    needs: [...outputs.keys()].filter((o) => o > 0 && moves(outputs[o])),
    /** The part of the damage they do not, by the stats */
    fixedAt: (stats: Float64Array) => {
      const values = fixedAt(stats)
      return sumOf(fixed, (_, i) => values[i])
    },
  }
}

/**
 * A member's formulas out of the whole team's, its teammates' builds only stats of theirs: compiled
 * once for each graph, whoever wears what
 */
export function createMemberFormulas() {
  const kept = new WeakMap<
    KqmFormulaIR,
    ReturnType<typeof compile> & {
      parts: Map<CharacterKey, ReturnType<typeof partOf>>
    }
  >()
  return (
    { graph, requirements, held, scale }: WholeFormula,
    characterKey: CharacterKey,
    /** The stats of its teammates' builds, by `member|stat` */
    others: Readonly<Record<string, number>>
  ): SearchFormulas => {
    let made = kept.get(graph)
    if (!made) kept.set(graph, (made = { ...compile(graph), parts: new Map() }))
    const { columnOf, valuesAt, parts } = made
    let part = parts.get(characterKey)
    if (!part) parts.set(characterKey, (part = partOf(graph, characterKey)))
    const { needs, fixedAt } = part
    const bare = new Float64Array(graph.columns.length)
    const give = (name: string, value: number) => {
      const column = columnOf(name)
      if (column >= 0) bare[column] = value
    }
    for (const name of held) give(name, 1)
    for (const name in others) give(name, others[name])
    const values = new Float64Array(1 + needs.length)
    return {
      columnOf: (stat) => columnOf(`${characterKey}|${stat}`),
      bare,
      valuesAt: (stats) => {
        const all = valuesAt(stats)
        values[0] = all[0] * scale
        for (let c = 0; c < needs.length; c++) values[c + 1] = all[needs[c]]
        return values
      },
      mins: needs.map((o) => requirements[o - 1].min),
      fixed: fixedAt(bare) * scale,
    }
  }
}
