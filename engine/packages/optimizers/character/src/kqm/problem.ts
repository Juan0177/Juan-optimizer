import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaDag } from './analyze.js'
import { parseFormulaDag } from './analyze.js'
import type { KqmFormulaIR } from './formulaIR.js'
import { analysisDag, graphValues, referenceSource } from './formulaIR.js'
import { splitFormulas } from './formulas.js'
import type { KqmStandard } from './standards.js'
import { kqmStandardOf } from './standards.js'
import type { KqmTries } from './tries.js'
import { TRIES, triesOf } from './tries.js'
import { wasmTries, wasmValues } from './wasmScore.js'

/** A compiled problem as it is sent to a worker */
export interface KqmProblemSpec {
  id: string
  graph?: KqmFormulaIR
  /** Legacy and hand-written problems can still supply precomputeSource. */
  source?: string
  nTerms: number
  mins: number[]
  /** The stats the damage or a requirement reads */
  scales: string[]
  /** The artifact standard (absent: KQMS) */
  standard?: KqmStandard
}

/** The rotation's damage and a member's requirements as a function of its artifacts */
export interface KqmProblem {
  /** Team damage, and each requirement's value */
  run: (values: Record<string, number>) => { total: number; cons: number[] }
  /**
   * Every formula's value (the damage terms, then the requirements) for stats in `columns` order:
   * the same array each time
   */
  valuesAt: (stats: Float64Array) => Float64Array
  /** The requirements' values alone */
  requirementsAt: (stats: Float64Array) => Float64Array
  /** Its score, for many builds that differ in their substats at a time: what searches use */
  tries: KqmTries
  /** The stats the formulas read, in the order of `valuesAt`'s array */
  columns: readonly string[]
  /** A stat's place in that array (-1: nothing reads it) */
  columnOf: (key: string) => number
  /** These stats as such an array (absent ones 0, as the formulas read them) */
  statsOf: (values: Record<string, number>) => Float64Array
  nTerms: number
  mins: number[]
  scales: Set<string>
  /** The artifact standard */
  standard: KqmStandard
  /**
   * Lazy formula DAG for exact per-set dependency, monotonicity and dominance proofs.
   */
  dag?: () => KqmFormulaDag | undefined
}

/** `precompute`'s read of a stat (one artifact slot, no initial value), as KQM compiles it */
const STAT_READ = /\(b\[0\]\.values\["([^"]*)"\] \?\? 0\)/g
/**
 * `splitFormulas`' bit of each stat: a search's tries change the substats, one or a few at a
 * time; the other stats (main stats, sets) change all together, between its searches
 */
const SPLIT_BIT: Record<string, number> = Object.fromEntries(
  allSubstatKeys.map((k, i) => [k, 1 << i])
)
const OTHER_BIT = 1 << allSubstatKeys.length

/** The compiled formulas writing their values into one array (`o`), not a new one each call */
const intoOut = (source: string) =>
  source.replace(
    /return \[([^\]]*)\]\s*$/,
    (_, list: string) =>
      `${list
        .split(',')
        .map((name, i) => `o[${i}]=${name};`)
        .join('')}return o`
  )

/** Lazy formula DAG parser in its own closure so raw source is freed once parsed and `spec` is not retained. */
function lazyDag(
  rawSource: string,
  index: Map<string, number>,
  columns: readonly string[],
  nTerms: number
): () => KqmFormulaDag | undefined {
  let source: string | undefined = rawSource
  let parsed: KqmFormulaDag | null | undefined
  return () => {
    if (parsed === undefined) {
      parsed =
        parseFormulaDag(
          source!.replace(
            STAT_READ,
            (_, key: string) => `V[${index.get(key)}]`
          ),
          columns,
          nTerms
        ) ?? null
      source = undefined
    }
    return parsed ?? undefined
  }
}

type Evaluator = Pick<KqmProblem, 'valuesAt' | 'dag'>

function javascriptFormulas(
  spec: Omit<KqmProblemSpec, 'id'>,
  inParts: boolean | 'auto',
  columns: string[],
  index: Map<string, number>
): Evaluator {
  const { graph, nTerms, mins } = spec
  const source = graph ? referenceSource(graph) : spec.source
  if (source === undefined) throw new Error('Missing KQM formulas')
  const out = new Float64Array(nTerms + mins.length)
  const arrayReads = source.replace(STAT_READ, (_, key: string) => {
    if (!index.has(key)) index.set(key, columns.push(key) - 1)
    return `V[${index.get(key)}]`
  })
  if (/\bb\[/.test(arrayReads)) {
    // Other read forms must still be evaluated by name.
    for (const key of spec.scales)
      if (!index.has(key)) index.set(key, columns.push(key) - 1)
    const compute = new Function('b', 'o', intoOut(source)) as (
      b: { values: Record<string, number> }[],
      o: Float64Array
    ) => Float64Array
    const arg = [{ values: {} as Record<string, number> }]
    return {
      valuesAt: (stats) => {
        arg[0].values = Object.fromEntries(columns.map((k, j) => [k, stats[j]]))
        return compute(arg, out)
      },
    }
  }
  // Above ~64 KB V8 struggles to optimize a single function in search workers.
  const split =
    (inParts === 'auto' ? source.length > 64_000 : inParts) &&
    splitFormulas(
      arrayReads,
      columns.map((k) => SPLIT_BIT[k] ?? OTHER_BIT),
      out
    )
  const dag = graph ? undefined : lazyDag(source, index, columns, nTerms)
  if (split) return { valuesAt: split, dag }
  const compute = new Function('V', 'o', intoOut(arrayReads)) as (
    V: Float64Array,
    o: Float64Array
  ) => Float64Array
  return { valuesAt: (stats) => compute(stats, out), dag }
}

/** Values asked for before they are worth compiling: a KQM problem's are asked for once or twice */
const STEPPED = 32

/** A graph's values, compiled once they are asked for again and again (`compiled`: as JavaScript) */
function valuesOfGraph(
  graph: KqmFormulaIR,
  compiled: () => KqmProblem['valuesAt']
): KqmProblem['valuesAt'] {
  let left = STEPPED
  let values = graphValues(graph)
  return (stats) => {
    if (left && !--left) values = wasmValues(graph) ?? compiled()
    return values(stats)
  }
}

/** `inParts` controls the JS evaluator. Use 'auto' for repeated worker searches. */
export function kqmProblem(
  spec: Omit<KqmProblemSpec, 'id'>,
  inParts: boolean | 'auto' = false,
  backend: 'auto' | 'javascript' = 'auto'
): KqmProblem {
  const { nTerms, mins, graph } = spec
  const columns = graph?.columns ?? []
  const index = new Map(columns.map((key, i) => [key, i]))
  const standard = kqmStandardOf(spec.standard)
  const scales = new Set(spec.scales)
  const inJavascript = () => javascriptFormulas(spec, inParts, columns, index)
  const compiles = !!graph && backend === 'auto'
  const evaluator: Evaluator = compiles
    ? { valuesAt: valuesOfGraph(graph, () => inJavascript().valuesAt) }
    : inJavascript()
  const { valuesAt } = evaluator
  const statsOf = (v: Record<string, number>) => {
    const stats = new Float64Array(columns.length)
    for (let i = 0; i < columns.length; i++) stats[i] = v[columns[i]] ?? 0
    return stats
  }
  const scoreOne = (stats: Float64Array) =>
    scoreFrom(valuesAt(stats), nTerms, mins)
  let dag = evaluator.dag
  if (graph) {
    let expanded: KqmFormulaDag | null | undefined
    dag = () => {
      if (expanded === undefined) expanded = analysisDag(graph, nTerms) ?? null
      return expanded ?? undefined
    }
  }
  let tries: KqmTries | undefined
  return {
    run: (v) => {
      const o = valuesAt(statsOf(v))
      return {
        total: scoreFrom(o, nTerms, mins).total,
        cons: Array.from(o.subarray(nTerms)),
      }
    },
    valuesAt,
    requirementsAt: graph
      ? graphValues(graph, graph.outputs.subarray(nTerms))
      : (stats) => valuesAt(stats).slice(nTerms),
    // (compiled for the searches that try rolls: others only ask for values)
    get tries() {
      if (!tries) {
        const wasm = compiles ? wasmTries(graph, nTerms, mins) : undefined
        tries = wasm
          ? checked(wasm, columns, scoreOne)
          : triesOf(columns, scoreOne)
      }
      return tries
    },
    columns,
    columnOf: (key) => index.get(key) ?? -1,
    statsOf,
    nTerms,
    mins,
    scales,
    standard,
    ...(dag && { dag }),
  }
}

/** A term that is no number counts as 0, the others as they are: rare, so scored apart */
function checked(
  tries: KqmTries,
  columns: readonly string[],
  scoreOne: (stats: Float64Array) => KqmScore
): KqmTries {
  const { rows, values, totals, deficits } = tries
  let fixed: Float64Array | undefined
  return {
    ...tries,
    fix(stats) {
      fixed = stats
      tries.fix(stats)
    },
    score(count) {
      tries.score(count)
      for (let i = 0; i < count; i++) {
        if (!Number.isNaN(totals[i]) && !Number.isNaN(deficits[i])) continue
        const stats = fixed
          ? new Float64Array(fixed)
          : new Float64Array(columns.length)
        rows.forEach((column, row) => {
          if (column >= 0) stats[column] = values[row * TRIES + i]
        })
        const { total, deficit } = scoreOne(stats)
        totals[i] = total
        deficits[i] = deficit
      }
    },
  }
}

export interface KqmScore {
  total: number
  /** How far the requirements are from being met (0: met), relative */
  deficit: number
}

export const DEFICIT_TOL = 1e-9

/**
 * The score of main stats no layout of Custom's set wanted rolls fits (as `placeRolls` gives
 * them): worse than any build's
 */
export const UNMADE: KqmScore = {
  total: Number.NEGATIVE_INFINITY,
  deficit: Number.POSITIVE_INFINITY,
}

/** Whether `a` is better than `b`: closer to the requirements, then more damage */
export const betterScore = (a: KqmScore, b: KqmScore) =>
  a.deficit < b.deficit - DEFICIT_TOL ||
  (a.deficit <= b.deficit + DEFICIT_TOL &&
    a.total > b.total + Math.abs(b.total) * 1e-12)

/** Best first (a stable order for ties) */
export const compareScores = (a: KqmScore, b: KqmScore) =>
  betterScore(a, b) ? -1 : betterScore(b, a) ? 1 : 0

export function scoreOf(
  problem: KqmProblem,
  values: Record<string, number>
): KqmScore {
  return scoreAt(problem, problem.statsOf(values))
}

/** `scoreOf` from the stats as an array (`problem.columns` order) */
export function scoreAt({ tries }: KqmProblem, stats: Float64Array): KqmScore {
  const { rows, values } = tries
  tries.fix(stats)
  for (let row = 0; row < rows.length; row++)
    if (rows[row] >= 0) values[row * TRIES] = stats[rows[row]]
  tries.score(1)
  return { total: tries.totals[0], deficit: tries.deficits[0] }
}

/** The score of the formulas' values: the damage terms' sum, and how far the requirements are */
function scoreFrom(
  o: Float64Array,
  nTerms: number,
  mins: readonly number[]
): KqmScore {
  let total = 0
  for (let i = 0; i < nTerms; i++) total += o[i] || 0
  let deficit = 0
  for (let j = 0; j < mins.length; j++) {
    const v = o[nTerms + j]
    const min = mins[j]
    if (!(v >= min)) deficit += (min - (v || 0)) / Math.max(Math.abs(min), 1e-9)
  }
  return { total, deficit }
}
