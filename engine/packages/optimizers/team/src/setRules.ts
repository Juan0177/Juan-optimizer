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

/** `exclusion` with every set of `arts` but `setKey` down to one piece: `setKey`'s 4 pieces in every build */
export function withOnlySet(
  exclusion: ArtSetExclusion,
  setKey: string,
  arts: readonly Pick<ICachedArtifact, 'setKey'>[]
): ArtSetExclusion {
  const only: ArtSetExclusion = { ...exclusion, rainbow: [2, 4] }
  for (const art of arts)
    if (art.setKey !== setKey)
      only[art.setKey as keyof ArtSetExclusion] = [2, 4]
  return only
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
