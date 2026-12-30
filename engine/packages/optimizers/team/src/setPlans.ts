import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { SetRule } from './setRules'

export const SLOTS = allArtifactSlotKeys.length
export const allSlots = Array.from({ length: SLOTS }, (_, s) => s)

/** The set bonuses a build aims for: `n` pieces of set `a` (4, or 2), and 2 of set `b` (-1: no set) */
export interface SetPlan {
  a: number
  n: 0 | 2 | 4
  b: number
}
export const NO_SETS: SetPlan = { a: -1, n: 0, b: -1 }
/** The plan of 4 pieces of one set, or 2 of each of two (none: `setKeys` lacks one) */
export const planWith = (
  sets: readonly string[],
  setKeys: readonly string[]
): SetPlan | undefined => {
  const [a, b = -1] = sets.map((key) => setKeys.indexOf(key))
  if (a < 0 || (sets.length > 1 && b < 0)) return undefined
  return { a, n: sets.length > 1 ? 2 : 4, b }
}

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

const worn = new Int32Array(SLOTS)
/**
 * Whether the set rules allow a build of a plan in which each other piece is of a set of its own,
 * but for one more of `extra` (2 more of one: a build of the plan with 4)
 */
const fits = (
  { a, n, b }: SetPlan,
  setCount: number,
  allowed: SetRule,
  extra = -1
) => {
  let count = n
  worn.fill(a, 0, n)
  if (b >= 0) worn[count++] = worn[count++] = b
  if (extra >= 0) worn[count++] = extra
  for (let set = 0; set < setCount && count < SLOTS; set++)
    if (set !== a && set !== b) worn[count++] = set
  return count === SLOTS && allowed(worn)
}
/** Whether the set rules leave a plan no build, in a pool of so many sets */
export const ruledOut = (
  plan: SetPlan,
  setCount: number,
  allowed: SetRule | undefined
) =>
  !!allowed &&
  !fits(plan, setCount, allowed) &&
  ![plan.a, plan.b].some(
    (set) => set >= 0 && fits(plan, setCount, allowed, set)
  )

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
  allowed: SetRule | undefined
}): SetPlan[] {
  const planned = setKeys
    .map((_, i) => i)
    .filter((i) => slotsWith[i].size >= 2 && counts(i))
  const none = Array.from(valuesOf(NO_SETS))
  const changes = (a: number, n: 2 | 4) => {
    const values = valuesOf({ a, n, b: -1 })
    return none.some((value, i) => value !== values[i])
  }
  /** Whether the bonus of 2 or 4 pieces changes anything, by set */
  const with2: boolean[] = []
  const with4: boolean[] = []
  for (const a of planned) {
    with2[a] = changes(a, 2)
    if (slotsWith[a].size >= 4) with4[a] = changes(a, 4)
  }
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
  /** Whether two sets have pieces for 4 slots together */
  const fillFour = (a: number, b: number) => {
    let slots = slotsWith[a].size
    for (const s of slotsWith[b]) if (!slotsWith[a].has(s)) slots++
    return slots >= 4
  }
  return [
    NO_SETS,
    ...planned.flatMap((a, i): SetPlan[] => [
      ...(slotsWith[a].size >= 4 ? [{ a, n: 4, b: -1 } as const] : []),
      { a, n: 2, b: -1 },
      ...planned
        .slice(i + 1)
        .filter((b) => fillFour(a, b))
        .map((b): SetPlan => ({ a, n: 2, b })),
    ]),
  ].filter((plan) => {
    const same = plainer(plan)
    return (
      !(same && (!allowed || fits(same, setKeys.length, allowed))) &&
      !ruledOut(plan, setKeys.length, allowed)
    )
  })
}
