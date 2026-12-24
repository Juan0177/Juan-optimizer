import type {
  ArtifactRarity,
  ArtifactSlotKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { createContext } from 'react'

/** How good a set of artifacts is, lowest first: the KQM tab's artifact tiers */
export const ratingTiers = ['casual', 'good', 'great', 'top'] as const
export type RatingTier = (typeof ratingTiers)[number]

/** Artifacts as they are rated: each slot's main stat, and their substats summed */
export interface RatedGear {
  slots: Partial<
    Record<
      ArtifactSlotKey,
      { mainStatKey: MainStatKey; rarity: ArtifactRarity }
    >
  >
  /** As shown (17.9 for 17.9%) */
  stats: Partial<Record<SubstatKey, number>>
}

/** Rolls in the stats that count for who wears them, in average 5★ ones */
export interface PieceRating {
  rolls: number
  /** How many of `ratingTiers` they reach */
  level: number
}

export interface GearRating extends PieceRating {
  /** The rolls of each stat that counts, most first */
  byStat: { key: SubstatKey; rolls: number }[]
  /** The rolls each tier has with these main stats, and KQM Standards */
  standards: Record<RatingTier | 'kqms', number>
  /** Slots with a piece */
  equipped: number
}

export interface GearRatingContextObj {
  /** The substats that count for the member whose gear is shown (none: its rolls change nothing) */
  counts: ReadonlySet<SubstatKey>
  /** The most of one that counts, as shown (22 for 22%), where only a requirement needs it */
  limits: Partial<Record<SubstatKey, number>>
  /**
   * What they count for: its optimization target, the team's damage or its own hits in the
   * rotation, or the team's damage in one assumed for a team without
   */
  by: 'target' | 'team' | 'member' | 'assumed'
  rate: (
    gear: readonly (ICachedArtifact | undefined)[] | RatedGear
  ) => GearRating
  ratePiece: (art: ICachedArtifact) => PieceRating
}

/**
 * How the artifacts of the member shown are rated. Undefined: being worked out; null: not at all
 * (no member, or none with an optimization target or a rotation to rate them for)
 */
export const GearRatingContext = createContext<
  GearRatingContextObj | null | undefined
>(null)
