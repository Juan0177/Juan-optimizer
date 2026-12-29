import { conditionalCatalog } from '@genshin-optimizer/engine/formulas'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  SetNum,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion, ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { TeamOptSetPair } from './solveTypes'

/** The piece counts set exclusion `rule` allows (as the solver reads it: 2 = 2–3 pieces, 4 = 4–5) */
export const allowedCounts = (rule: readonly number[] | undefined) =>
  rule?.includes(2)
    ? rule.includes(4)
      ? [0, 1]
      : [0, 1, 4, 5]
    : rule?.includes(4)
      ? [0, 1, 2, 3]
      : [0, 1, 2, 3, 4, 5]

export const allowedSetCounts = (exclusion: ArtSetExclusion, setKey: string) =>
  allowedCounts(exclusion[setKey as keyof ArtSetExclusion])

/**
 * Whether a build keeps to a member's set rules (its Optimize tab's set exclusions), as the solver
 * reads them: each set's piece count, and "rainbow" for the number of pieces whose set has one
 */
export function meetsSetRules(
  arts: readonly Pick<ICachedArtifact, 'setKey'>[],
  exclusion: ArtSetExclusion | undefined
): boolean {
  if (!exclusion || !Object.keys(exclusion).length) return true
  const counts = new Map<string, number>()
  for (const { setKey } of arts)
    counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  for (const [setKey, n] of counts)
    if (!allowedSetCounts(exclusion, setKey).includes(n)) return false
  const singles = [...counts.values()].filter((n) => n === 1).length
  // (two 2-piece bonuses turned off: a full build with no 4 pieces of a set needs 2+ mixed pieces)
  if (
    exclusion.twoTwo?.length &&
    arts.length === 5 &&
    Math.max(...counts.values()) < 4 &&
    singles < 2
  )
    return false
  return allowedCounts(exclusion.rainbow).includes(singles)
}

/** Whether a build keeps to set rules, by the set of each of its pieces (-1: no piece) */
export type SetRule = (sets: ArrayLike<number>) => boolean
/** Set rules for sets told by their place in `setKeys` (none: no rule) */
export type SetRules = (setKeys: readonly string[]) => SetRule | undefined

/** `meetsSetRules` for a search that asks often */
export function setRuleOf(
  setKeys: readonly string[],
  exclusion: ArtSetExclusion | undefined
): SetRule | undefined {
  if (!exclusion || !Object.values(exclusion).some((rule) => rule?.length))
    return undefined
  const may = setKeys.map((setKey) => {
    const allowed = allowedSetCounts(exclusion, setKey)
    return Array.from({ length: 6 }, (_, n) => allowed.includes(n))
  })
  const mayAlone = Array.from({ length: 6 }, (_, n) =>
    allowedCounts(exclusion.rainbow).includes(n)
  )
  const noPairs = !!exclusion.twoTwo?.length
  return (sets) => {
    let alone = 0
    let most = 0
    let worn = 0
    for (let i = 0; i < sets.length; i++) {
      const set = sets[i]
      if (set < 0) continue
      worn++
      let n = 1
      let isFirst = true
      for (let j = 0; j < sets.length; j++)
        if (j !== i && sets[j] === set) {
          n++
          if (j < i) isFirst = false
        }
      if (!isFirst) continue
      if (!may[set][n]) return false
      if (n === 1) alone++
      if (n > most) most = n
    }
    if (noPairs && worn === 5 && most < 4 && alone < 2) return false
    return mayAlone[alone]
  }
}

/** Set rules that look at the pieces themselves */
export const rulesOfPieces =
  (allows: (arts: readonly Pick<ICachedArtifact, 'setKey'>[]) => boolean) =>
  (setKeys: readonly string[]): SetRule =>
  (sets) => {
    const arts: Pick<ICachedArtifact, 'setKey'>[] = []
    for (let i = 0; i < sets.length; i++)
      if (sets[i] >= 0)
        arts.push({ setKey: setKeys[sets[i]] as ArtifactSetKey })
    return allows(arts)
  }

/**
 * Whether some build of `arts` (a piece in each slot they have pieces for) keeps to `exclusion`:
 * searched slot by slot, a branch dropped once a set can no longer reach a count it allows or more
 * pieces stay alone than "rainbow" allows; still undecided after `budget` steps, it counts as kept
 */
export function setRulesReachable(
  arts: readonly Pick<ICachedArtifact, 'setKey' | 'slotKey'>[],
  exclusion: ArtSetExclusion | undefined,
  budget = 100_000
): boolean {
  if (!exclusion || !Object.keys(exclusion).length) return true
  const bySlot = new Map<ArtifactSlotKey, Set<ArtifactSetKey>>()
  for (const { slotKey, setKey } of arts)
    bySlot.set(slotKey, (bySlot.get(slotKey) ?? new Set()).add(setKey))
  const slots = [...bySlot.values()].map((sets) => [...sets])
  const alone = Math.max(...allowedCounts(exclusion.rainbow))
  const counts = new Map<ArtifactSetKey, number>()
  const chosen: Pick<ICachedArtifact, 'setKey'>[] = []
  let steps = 0
  const search = (i: number): boolean => {
    if (++steps > budget) return true
    if (i === slots.length) return meetsSetRules(chosen, exclusion)
    let stuck = 0
    for (const [setKey, n] of counts) {
      const allowed = allowedSetCounts(exclusion, setKey)
      const more = slots.slice(i).filter((s) => s.includes(setKey)).length
      if (!allowed.some((c) => c >= n && c <= n + more)) return false
      if (n === 1 && !allowed.some((c) => c > 1 && c <= 1 + more)) stuck++
    }
    if (stuck > alone) return false
    for (const setKey of slots[i]) {
      counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
      chosen.push({ setKey })
      const found = search(i + 1)
      chosen.pop()
      const n = counts.get(setKey)! - 1
      if (n) counts.set(setKey, n)
      else counts.delete(setKey)
      if (found) return true
    }
    return false
  }
  return search(0)
}

/** The set a build has 4 or more pieces of */
export function fourPieceSet(arts: readonly Pick<ICachedArtifact, 'setKey'>[]) {
  const counts = new Map<string, number>()
  for (const { setKey } of arts)
    counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  return [...counts].find(([, n]) => n >= 4)?.[0]
}

export const SET_KEYS = new Set<string>(allArtifactSetKeys)

export const WEAPON_KEYS = new Set<string>(allWeaponKeys)

/** Whether a set's `count`-piece effect has a state of its own (a switch) */
const hasSetConditional = (setKey: string, count: SetNum) =>
  !!conditionalCatalog.artifacts[setKey as ArtifactSetKey]?.docs[count]?.length

/**
 * The sets `arts` have pieces of in four slots, their 4-piece allowed by `exclusion`; with `two`,
 * also those in two slots whose 2-piece effect has a switch
 */
export function wearableSets(
  arts: readonly ICachedArtifact[],
  exclusion: ArtSetExclusion,
  two = false
): string[] {
  const slots = new Map<string, Set<ArtifactSlotKey>>()
  for (const art of arts) {
    const has = slots.get(art.setKey) ?? new Set()
    slots.set(art.setKey, has.add(art.slotKey))
  }
  return [...slots]
    .filter(([setKey, has]) => {
      const allowed = allowedSetCounts(exclusion, setKey)
      return (
        (has.size >= 4 && allowed.includes(4)) ||
        (two &&
          has.size >= 2 &&
          allowed.includes(2) &&
          hasSetConditional(setKey, 2))
      )
    })
    .map(([setKey]) => setKey)
}

/** The two distinct bonuses these pieces can fit into four different slots. */
export function wearablePairs(
  arts: readonly ICachedArtifact[],
  exclusion: ArtSetExclusion
): TeamOptSetPair[] {
  const slotsBySet = new Map<ArtifactSetKey, Set<ArtifactSlotKey>>()
  for (const { setKey, slotKey } of arts) {
    const slots = slotsBySet.get(setKey) ?? new Set<ArtifactSlotKey>()
    slotsBySet.set(setKey, slots.add(slotKey))
  }
  const sets = [...slotsBySet.keys()]
    .filter(
      (key) =>
        slotsBySet.get(key)!.size >= 2 &&
        allowedSetCounts(exclusion, key).includes(2) &&
        !!conditionalCatalog.artifacts[key as ArtifactSetKey]?.setNums.includes(
          2
        )
    )
    .sort()
  const pairs: TeamOptSetPair[] = []
  for (const [i, a] of sets.entries())
    for (const b of sets.slice(i + 1))
      if (new Set([...slotsBySet.get(a)!, ...slotsBySet.get(b)!]).size >= 4)
        pairs.push([a, b])
  return pairs
}
