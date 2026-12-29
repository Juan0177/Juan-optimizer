import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import {
  graphValues,
  kqmFormulaIR,
  kqmOperations,
  kqmProblem,
} from '@genshin-optimizer/gi/solver'
import type { SearchProblem } from './searchProblem'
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
  areSums?: boolean
  /** The part of the damage no piece changes */
  fixed: number
}

const [READ, ADD, MUL] = kqmOperations.keys()

function compile(graph: KqmFormulaIR) {
  const { columnOf, valuesAt } = kqmProblem({
    graph,
    nTerms: graph.outputs.length,
    mins: [],
    scales: [],
  })
  return { columnOf, valuesAt }
}

/** The part of a graph's first output that stays when only the steps of `moves` change, by the stats */
function fixedPart(graph: KqmFormulaIR, moves: (step: number) => boolean) {
  const { ops, starts, args, outputs } = graph
  /** That part as products of steps, which add up to it */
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
  const valuesAt = graphValues(graph, Int32Array.from(products.flat()))
  return (stats: Float64Array) => {
    const values = valuesAt(stats)
    let at = 0
    let sum = 0
    for (const { length } of products) {
      let product = 1
      for (let i = 0; i < length; i++) product *= values[at++]
      sum += product
    }
    return sum
  }
}

/** What a step hangs on: nothing, sets, a sum of stats (each at a fixed amount) and sets, or more */
const FIXED = 0
const OF_SETS = 1
const SUM = 2
const MORE = 3
/** Whether a graph's outputs after the first are sums of stats and of what the sets give */
function areSums({ ops, starts, args, columns, outputs }: KqmFormulaIR) {
  const sets = new Set<string>(allArtifactSetKeys)
  const kinds = new Uint8Array(ops.length)
  const kindOf = (step: number) => (step < 0 ? FIXED : kinds[step])
  for (let step = 0; step < ops.length; step++) {
    const from = starts[step]
    if (ops[step] === READ) {
      kinds[step] = sets.has(columns[args[from]]) ? OF_SETS : SUM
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

export function formulasOf({
  objective,
  constraints,
}: Pick<SearchProblem, 'objective' | 'constraints'>): SearchFormulas {
  const graph = kqmFormulaIR([objective, ...constraints.map((c) => c.value)])
  const { columnOf, valuesAt } = compile(graph)
  const bare = new Float64Array(graph.columns.length)
  return {
    columnOf,
    bare,
    valuesAt,
    mins: constraints.map((c) => c.min),
    areSums: areSums(graph),
    fixed: fixedPart(graph, (step) => step >= 0)(bare),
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
  return {
    /** The requirements its pieces change, by their place among the outputs */
    needs: [...outputs.keys()].filter((o) => o > 0 && moves(outputs[o])),
    fixedAt: fixedPart(graph, moves),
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
