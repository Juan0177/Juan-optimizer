import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { SearchProblem } from './searchProblem'

export const SLOTS = allArtifactSlotKeys.length
export const allSlots = Array.from({ length: SLOTS }, (_, s) => s)

/** The set bonuses a build aims for: `n` pieces of set `a` (4, or 2), and 2 of set `b` (-1: no set) */
export interface SetPlan {
  a: number
  n: 0 | 2 | 4
  b: number
}
export const NO_SETS: SetPlan = { a: -1, n: 0, b: -1 }

/** The slots that hold a plan's sets; the others are free */
export interface Layout {
  a: readonly number[]
  b: readonly number[]
  /** What each slot holds: any piece (0), one of the first set (1) or of the second (2) */
  kinds: readonly number[]
  /**
   * Whether a piece of `set` in the free slot `s` makes the build one of another layout too (the
   * first slots with a set's pieces are its own)
   */
  takes: (plan: SetPlan, set: number, s: number) => boolean
}
const layout = (a: readonly number[], b: readonly number[] = []): Layout => ({
  a,
  b,
  kinds: allSlots.map((s) => (a.includes(s) ? 1 : b.includes(s) ? 2 : 0)),
  takes: (plan, set, s) =>
    (set === plan.a && s < a[a.length - 1]) ||
    (set === plan.b && s < b[b.length - 1]),
})
const pairsOf = (from: readonly number[]) =>
  from.flatMap((x, i) => from.slice(i + 1).map((y) => [x, y]))
/** Each pair of slots 2 pieces of a set can be in, and for each the pairs that leave them free */
export const TWO_SLOTS = pairsOf(allSlots)
export const BESIDE = TWO_SLOTS.map((a) =>
  TWO_SLOTS.flatMap((b, q) => (b.some((s) => a.includes(s)) ? [] : [q]))
)
const FREE = [layout([])]
const TWO = TWO_SLOTS.map((a) => layout(a))
const TWO_TWO = TWO_SLOTS.flatMap((a) =>
  pairsOf(allSlots.filter((s) => !a.includes(s))).map((b) => layout(a, b))
)
const FOUR = allSlots.map((free) => layout(allSlots.filter((s) => s !== free)))
export const layoutsOf = ({ a, n, b }: SetPlan): readonly Layout[] =>
  n === 4 ? FOUR : a < 0 ? FREE : b < 0 ? TWO : TWO_TWO

/**
 * Whether the set rules allow some build of a plan, `more` pieces of its sets on top and the rest
 * each of another set (2 more of one: a build of the plan with 4)
 */
const fits = (
  { a, n, b }: SetPlan,
  more: number,
  setKeys: readonly string[],
  allowed: NonNullable<SearchProblem['allowed']>
) => {
  const needed = [...Array<number>(n).fill(a), ...(b < 0 ? [] : [b, b])].map(
    (i) => setKeys[i]
  )
  const others = setKeys
    .filter((_, i) => i !== a && i !== b)
    .slice(0, SLOTS - needed.length - more)
  if (needed.length + more + others.length < SLOTS) return false
  return [...(more ? new Set(needed) : [''])].some((extra) =>
    allowed(
      [...needed, ...Array<string>(more).fill(extra), ...others].map(
        (setKey) => ({ setKey }) as ICachedArtifact
      )
    )
  )
}
/** Whether the set rules leave a plan no build */
export const ruledOut = (
  plan: SetPlan,
  setKeys: readonly string[],
  allowed: SearchProblem['allowed']
) =>
  !!allowed &&
  !fits(plan, 0, setKeys, allowed) &&
  !(plan.n && fits(plan, 1, setKeys, allowed))

/** The set plans worth a look, in a pool of `setKeys` */
export function setPlans({
  setKeys,
  slotsWith,
  counts,
  valuesOf,
  allowed,
}: {
  setKeys: readonly string[]
  /** Per set, the slots it has a piece for */
  slotsWith: readonly ReadonlySet<number>[]
  /** Whether a set can matter at all */
  counts: (set: number) => boolean
  /** The formulas with a plan's bonuses, at some usual stats */
  valuesOf: (plan: SetPlan) => ArrayLike<number>
  allowed: SearchProblem['allowed']
}): SetPlan[] {
  const none = valuesOf(NO_SETS)
  const changes = (n: 2 | 4) =>
    setKeys.map((_, a) => {
      const values = valuesOf({ a, n, b: -1 })
      return Array.from(values).some((value, i) => value !== none[i])
    })
  const with2 = changes(2)
  const with4 = changes(4)
  /** The plan without a bonus of this one that changes nothing */
  const plainer = ({ a, n, b }: SetPlan): SetPlan | undefined =>
    n === 4
      ? with4[a]
        ? undefined
        : { a, n: 2, b: -1 }
      : b >= 0 && !(with2[a] && with2[b])
        ? { a: with2[a] ? a : b, n: 2, b: -1 }
        : n === 2 && !with2[a]
          ? NO_SETS
          : undefined
  const planned = setKeys
    .map((_, i) => i)
    .filter((i) => slotsWith[i].size >= 2 && counts(i))
  return [
    NO_SETS,
    ...planned.flatMap((a, i): SetPlan[] => [
      ...(slotsWith[a].size >= 4 ? [{ a, n: 4, b: -1 } as const] : []),
      { a, n: 2, b: -1 },
      ...planned
        .slice(i + 1)
        .filter((b) => new Set([...slotsWith[a], ...slotsWith[b]]).size >= 4)
        .map((b): SetPlan => ({ a, n: 2, b })),
    ]),
  ].filter((plan) => {
    const same = plainer(plan)
    return (
      !(same && (!allowed || fits(same, 0, setKeys, allowed))) &&
      !ruledOut(plan, setKeys, allowed)
    )
  })
}
