import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import type { ArtifactsBySlot } from '@genshin-optimizer/gi/solver'
import { buildAllowed, exclusionMasks } from '@genshin-optimizer/gi/solver'
import type { UnmetConstraint } from './Components/BuildAlert'

/**
 * The equipped build against a run's best, when none of the builds found beats it: its score
 * and the best's, and why the run left it out (none: it is the best there is)
 */
export type EquippedVerdict = {
  value: number
  best: number
  /** The minimums it misses */
  unmet: UnmetConstraint[]
  /** Its artifacts the run may not use (excluded, or out of the main stat or level filters) */
  outside: number
  /** Its artifact sets go against the set rules */
  sets: boolean
}

/** Within this share the two scores are one (the GPU's single precision) */
const SAME = 1e-6

/**
 * `equipped` (its artifacts, by id and set) beside the run's best score: undefined when a build
 * found beats it, else what keeps it out of the results
 */
export function equippedVerdict({
  equipped,
  value,
  best,
  constraints,
  pool,
  exclusion,
}: {
  equipped: readonly { id: string; setKey: ArtifactSetKey }[]
  /** Its score with the run's target */
  value: number
  /** The best build's */
  best: number
  /** The run's minimums, with its value for each */
  constraints: readonly (UnmetConstraint & { value: number; min: number })[]
  /** The artifacts the run used */
  pool: ArtifactsBySlot
  exclusion: ArtSetExclusion
}): EquippedVerdict | undefined {
  if (!equipped.length || !Number.isFinite(value) || !Number.isFinite(best))
    return undefined
  if (best > value + Math.abs(value) * SAME) return undefined
  const used = new Set(
    allArtifactSlotKeys.flatMap((slot) => pool.values[slot].map((a) => a.id))
  )
  const sets = allArtifactSlotKeys.map(
    (_, i) => equipped[i]?.setKey as ArtifactSetKey | undefined
  )
  return {
    value,
    best,
    unmet: constraints
      .filter((c) => c.value < c.min)
      .map(({ key, name, minimum }) => ({ key, name, minimum })),
    outside: equipped.filter((a) => !used.has(a.id)).length,
    sets: !buildAllowed(sets, exclusionMasks(exclusion)),
  }
}
