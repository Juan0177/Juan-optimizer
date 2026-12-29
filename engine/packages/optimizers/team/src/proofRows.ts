import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import { kqmFormulaIR, kqmOperations } from '@genshin-optimizer/gi/solver'
import type { CeilingRows } from './ceilings'
import type { SearchProblem } from './searchProblem'
import type { SetPlan } from './setPlans'
import { NO_SETS, ruledOut } from './setPlans'
import type { SetRule } from './setRules'

const READ = kqmOperations.indexOf('read')
const THRESHOLD = kqmOperations.indexOf('threshold')

/** What a build is made of: a piece per slot, and the bonuses of its set plan */
export interface ProofRows {
  /** The damage, then the requirements `mins` are of */
  graph: KqmFormulaIR
  mins: number[]
  /** All rows' stats: the pieces', then the set bonuses' */
  ceilingRows: CeilingRows
  /** The pieces' rows, slot by slot */
  bySlot: number[][]
  /** Per piece's row */
  pieces: ICachedArtifact[]
  sets: number[]
  /** How many sets there are, and the graph's column of each one's piece count (-1: none) */
  setColumns: number[]
  /** The set rules, by those places of the sets */
  allowed: SetRule | undefined
  /** Every build is one of these (4 pieces of a set are 2 as well) */
  plans: SetPlan[]
  /** The rows of a plan's bonuses, two of them: two sets are either way around */
  bonusRows: (plan: SetPlan) => (readonly [number, number])[]
  /** The plan of a build's rows */
  planOf: (build: readonly number[]) => SetPlan
}

/** The set bonus so many pieces are asked for (0: none a set plan tells apart) */
const bonusOfPieces = (pieces: number) =>
  pieces > 1 && pieces <= 2 ? 2 : pieces > 3 && pieces <= 4 ? 4 : 0

/**
 * The columns of the set bonuses (past the graph's own), and per instruction that asks for so many
 * pieces of a set its bonus. `undefined`: a formula reads a set's piece count in some other way.
 */
function readBonuses(
  { ops, starts, args, constants, columns }: KqmFormulaIR,
  setColumns: readonly number[]
) {
  const setOf = new Map(setColumns.map((k, set) => [k, set]))
  const bonusOf = new Map<number, number>()
  const bonuses = new Map<string, number>()
  for (let id = 0; id < ops.length; id++) {
    if (ops[id] === READ) continue
    for (let j = starts[id]; j < starts[id + 1]; j++) {
      const read = args[j]
      const set =
        read >= 0 && ops[read] === READ
          ? setOf.get(args[starts[read]])
          : undefined
      if (set === undefined) continue
      const from = args[starts[id] + 1]
      const n = from < 0 ? bonusOfPieces(constants[~from]) : 0
      if (ops[id] !== THRESHOLD || j !== starts[id] || !n) return undefined
      const key = `${set}|${n}`
      const column = bonuses.get(key) ?? columns.length + bonuses.size
      bonuses.set(key, column)
      bonusOf.set(id, column)
    }
  }
  return { bonusOf, bonuses, width: columns.length + bonuses.size }
}

/** `undefined`: a slot has no piece, or a formula counts a set's pieces in a way no plan tells */
export function proofRows(problem: SearchProblem): ProofRows | undefined {
  const { arts, objective, rules } = problem
  const setKeys = [...new Set<string>(arts.map((art) => art.setKey))]
  const allowed = rules?.(setKeys)
  // so many pieces of a set: what the set plan says, no formula
  const setNeeds: { set: number; n: number }[] = []
  const constraints = problem.constraints.filter(({ value, min }) => {
    const set = value.operation === 'read' ? setKeys.indexOf(value.path[1]) : -1
    if (set >= 0) setNeeds.push({ set, n: bonusOfPieces(min) })
    return set < 0
  })
  const graph = kqmFormulaIR([objective, ...constraints.map((c) => c.value)])
  const setColumns = setKeys.map((key) => graph.columns.indexOf(key))
  const read = readBonuses(graph, setColumns)
  if (!read || setNeeds.some(({ n }) => !n)) return undefined
  const { bonusOf, width } = read

  const pieces: ICachedArtifact[] = []
  const sets: number[] = []
  const stats: Float64Array[] = []
  const bonuses: (number[] | undefined)[] = []
  const bySlot = allArtifactSlotKeys.map((slotKey) =>
    arts
      .filter((art) => art.slotKey === slotKey)
      .map((art) => {
        const row = new Float64Array(width)
        const values = problem.values(art)
        for (const key in values) {
          const k = graph.columns.indexOf(key)
          if (k >= 0 && !setColumns.includes(k)) row[k] = values[key]
        }
        bonuses.push(undefined)
        sets.push(setKeys.indexOf(art.setKey))
        pieces.push(art)
        return stats.push(row) - 1
      })
  )
  if (bySlot.some((own) => !own.length)) return undefined

  /** (with set rules, a set no formula reads can still be one they ask for) */
  const counted = setKeys.map(
    (_, set) =>
      !!allowed ||
      setColumns[set] >= 0 ||
      setNeeds.some((need) => need.set === set)
  )
  const slotsWith = setKeys.map(
    (_, set) =>
      new Set(
        bySlot.flatMap((own, s) =>
          own.some((i) => sets[i] === set) ? [s] : []
        )
      )
  )
  const withPieces = (n: number) =>
    [...setKeys.keys()].filter((i) => counted[i] && slotsWith[i].size >= n)
  const bonusRow = (set: number, n: number) => {
    const row = new Float64Array(width)
    const own = [2, 4].flatMap((pieces) => {
      const column = read.bonuses.get(`${set}|${pieces}`)
      return pieces <= n && column !== undefined ? [column] : []
    })
    for (const k of own) row[k] = 1
    bonuses.push(own)
    return stats.push(row) - 1
  }
  const twos = withPieces(2)
  const [two, otherTwo] = [0, 1].map(
    () => new Map([-1, ...twos].map((set) => [set, bonusRow(set, 2)]))
  )
  const four = new Map(withPieces(4).map((set) => [set, bonusRow(set, 4)]))
  const plans = [
    NO_SETS,
    ...twos.flatMap((a, i): SetPlan[] => [
      { a, n: 2, b: -1 },
      ...twos
        .slice(i + 1)
        .filter((b) => new Set([...slotsWith[a], ...slotsWith[b]]).size >= 4)
        .map((b): SetPlan => ({ a, n: 2, b })),
    ]),
    ...[...four.keys()].map((a): SetPlan => ({ a, n: 4, b: -1 })),
  ].filter(
    (plan) =>
      !ruledOut(plan, setKeys.length, allowed) &&
      setNeeds.every(
        ({ set, n }) => plan.n >= n && (plan.a === set || plan.b === set)
      )
  )
  return {
    graph,
    mins: constraints.map((c) => c.min),
    ceilingRows: { stats, width, bonuses, bonusOf },
    bySlot,
    pieces,
    sets,
    setColumns,
    allowed,
    plans,
    bonusRows: ({ a, n, b }) =>
      n === 4
        ? [[four.get(a)!, otherTwo.get(-1)!]]
        : [
            [two.get(a)!, otherTwo.get(b)!],
            [two.get(b)!, otherTwo.get(a)!],
          ],
    planOf: (build) => {
      const [first, second] = [...new Set(build.map((i) => sets[i]))]
        .map((set) => ({ set, n: build.filter((i) => sets[i] === set).length }))
        .filter(({ set, n }) => counted[set] && n >= 2)
        .sort((x, y) => y.n - x.n)
      return first
        ? { a: first.set, n: first.n < 4 ? 2 : 4, b: second?.set ?? -1 }
        : NO_SETS
    },
  }
}
