import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaDag } from './analyze.js'
import { parseFormulaDag } from './analyze.js'
import { splitFormulas } from './formulas.js'
import type { KqmStandard } from './standards.js'
import { kqmStandardOf } from './standards.js'

/** A compiled problem as it is sent to a worker */
export interface KqmProblemSpec {
  id: string
  /** `precomputeSource` of the damage terms, then the requirements */
  source: string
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
   * Every formula's value (the damage terms, then the requirements) in one array, the same one
   * each time: no garbage in the search's millions of calls
   */
  values: (values: Record<string, number>) => Float64Array
  /**
   * `values` from the stats as an array (`columns` order), the same one each time: what the
   * search's hot loop uses (stats read by name from an object cost several times the arithmetic)
   */
  valuesAt: (stats: Float64Array) => Float64Array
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
   * Parsed formula DAG for exact per-set dependency, monotonicity and dominance proofs (parsed
   * on the first call: only the exact searches read it, and a team's is several MB)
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

/**
 * `inParts`: the formulas run in parts that run again only where the stats changed
 * (`splitFormulas`: the same values), for a search's millions of evaluations; the page scores
 * each of its hundreds of problems a few times, and splitting one costs ~4 MB of garbage
 */
export function kqmProblem(
  spec: Omit<KqmProblemSpec, 'id'>,
  inParts = false
): KqmProblem {
  const { nTerms, mins } = spec
  const out = new Float64Array(nTerms + mins.length)
  // ...and reading the stats from an array, one entry per stat read (`V[j]`), instead of by name
  // from an object (`b[0].values["key"] ?? 0`): the search's stat objects hold a different set of
  // keys per set and main stat, and those reads cost several times the arithmetic. The same
  // values either way: `statsOf` keeps the `?? 0`, and the formulas read each stat once.
  const columns: string[] = []
  const index = new Map<string, number>()
  const arrayReads = spec.source.replace(STAT_READ, (_, key: string) => {
    let j = index.get(key)
    if (j === undefined) {
      j = columns.length
      index.set(key, j)
      columns.push(key)
    }
    return `V[${j}]`
  })
  const statsOf = (
    v: Record<string, number>,
    into = new Float64Array(columns.length)
  ) => {
    for (let j = 0; j < columns.length; j++) into[j] = v[columns[j]] ?? 0
    return into
  }
  let valuesAt: (stats: Float64Array) => Float64Array
  let values: (v: Record<string, number>) => Float64Array
  let dag: KqmProblem['dag']
  if (/\bb\[/.test(arrayReads)) {
    // (a read in another form: by name, as `precompute` wrote them, the array's stats included)
    for (const key of spec.scales)
      if (!index.has(key)) index.set(key, columns.push(key) - 1)
    const compute = new Function('b', 'o', intoOut(spec.source)) as (
      b: { values: Record<string, number> }[],
      o: Float64Array
    ) => Float64Array
    const arg = [{ values: {} as Record<string, number> }]
    values = (v) => {
      arg[0].values = v
      return compute(arg, out)
    }
    valuesAt = (stats) =>
      values(Object.fromEntries(columns.map((k, j) => [k, stats[j]])))
  } else {
    dag = lazyDag(spec.source, index, columns, nTerms)
    const split =
      inParts &&
      splitFormulas(
        arrayReads,
        columns.map((k) => SPLIT_BIT[k] ?? OTHER_BIT),
        out
      )
    if (split) valuesAt = split
    else {
      const compute = new Function('V', 'o', intoOut(arrayReads)) as (
        V: Float64Array,
        o: Float64Array
      ) => Float64Array
      valuesAt = (stats) => compute(stats, out)
    }
    const scratch = new Float64Array(columns.length)
    values = (v) => valuesAt(statsOf(v, scratch))
  }
  return {
    run: (v) => {
      const o = values(v)
      let total = 0
      for (let i = 0; i < nTerms; i++) total += o[i] || 0
      return { total, cons: Array.from(o.subarray(nTerms)) }
    },
    values,
    valuesAt,
    columns,
    columnOf: (key) => index.get(key) ?? -1,
    statsOf: (v) => statsOf(v),
    nTerms,
    mins,
    scales: new Set(spec.scales),
    standard: kqmStandardOf(spec.standard),
    ...(dag && { dag }),
  }
}

export interface KqmScore {
  total: number
  /** How far the requirements are from being met (0: met), relative */
  deficit: number
}

export const DEFICIT_TOL = 1e-9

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
  return scoreFrom(problem, problem.values(values))
}

/** `scoreOf` from the stats as an array (`problem.columns` order; see `KqmProblem.valuesAt`) */
export function scoreAt(problem: KqmProblem, stats: Float64Array): KqmScore {
  return scoreFrom(problem, problem.valuesAt(stats))
}

/** The score of the formulas' values: the damage terms' sum, and how far the requirements are */
function scoreFrom(problem: KqmProblem, o: Float64Array): KqmScore {
  const { nTerms, mins } = problem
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
