import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'

/** The sets that give their wearer Energy in combat or take it, with the pieces that takes */
const OWN_ENERGY_SETS: readonly (readonly [ArtifactSetKey, number])[] = [
  ['ScrollOfTheHeroOfCinderCity', 2],
  ['ShimenawasReminiscence', 4],
]

/** Those that `sets` have the pieces for: builds alike in them get the same Energy from their sets */
export const ownEnergySets = (
  sets: Partial<Record<string, number>> | undefined
) =>
  OWN_ENERGY_SETS.filter(([key, pieces]) => (sets?.[key] ?? 0) >= pieces).map(
    ([key]) => key
  )
