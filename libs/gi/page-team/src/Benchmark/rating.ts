import { objMap } from '@genshin-optimizer/common/util'
import type { MemberSubstats } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc, ICachedArtifact } from '@genshin-optimizer/gi/db'
import {
  KQM_FIXED_ROLLS,
  KQM_FOUR_STAR_ROLLS_LESS,
  KQM_FOUR_STAR_SCALE,
  KQM_PIECE_CAP,
  KQM_ROLLS,
  KQM_SUBSTAT_ROLLS,
  KQM_TIERS,
} from '@genshin-optimizer/gi/solver'
import {
  type GearRating,
  type GearRatingContextObj,
  type PieceRating,
  type RatedGear,
  type RatingTier,
  ratingTiers,
} from '@genshin-optimizer/gi/ui'

type RatedArtifact = Pick<
  ICachedArtifact,
  'slotKey' | 'mainStatKey' | 'rarity'
> & {
  substats: readonly Pick<
    ICachedArtifact['substats'][number],
    'key' | 'accurateValue'
  >[]
}

export function artifactGear(
  arts: readonly (RatedArtifact | undefined)[]
): RatedGear {
  const gear: RatedGear = { slots: {}, stats: {} }
  for (const art of arts) {
    if (!art) continue
    gear.slots[art.slotKey] = art
    for (const { key, accurateValue } of art.substats)
      if (key) gear.stats[key] = (gear.stats[key] ?? 0) + accurateValue
  }
  return gear
}

/** A theorycraft build's (of typed-in stats: nothing to rate) */
export const tcGear = ({
  artifact: { slots, substats },
  directStats,
}: Pick<BuildTc, 'artifact' | 'directStats'>): RatedGear | undefined =>
  directStats
    ? undefined
    : {
        slots: Object.fromEntries(
          allArtifactSlotKeys.flatMap((slotKey) => {
            const { statKey, rarity, isEmpty } = slots[slotKey]
            return isEmpty ? [] : [[slotKey, { mainStatKey: statKey, rarity }]]
          })
        ),
        stats: substats.stats,
      }

/** As shown: 22 for 22% */
const asShown = (key: SubstatKey, value: number) =>
  key.endsWith('_') ? value * 100 : value
const averageRolls = (key: SubstatKey, value: number) =>
  value / asShown(key, KQM_SUBSTAT_ROLLS[key])

/** The substats that count, and the most of those that only a requirement needs (as shown) */
export type Useful = {
  keys: readonly SubstatKey[]
  limits: GearRatingContextObj['limits']
}
const usefulRolls = (key: SubstatKey, value: number, { limits }: Useful) =>
  averageRolls(key, Math.min(value, limits[key] ?? value))

/**
 * What a standard has in the stats that count (`rollsIn`): of one with a limit, no more than that,
 * as the artifacts rated
 */
function within(
  rollsIn: (keys: readonly SubstatKey[]) => number,
  { keys, limits }: Useful
) {
  const free = keys.filter((key) => limits[key] === undefined)
  const all = rollsIn(keys)
  if (free.length === keys.length) return all
  return Math.min(
    all,
    keys.reduce(
      (sum, key) => sum + averageRolls(key, limits[key] ?? 0),
      rollsIn(free)
    )
  )
}

const MAINS: Partial<Record<ArtifactSlotKey, MainStatKey>> = {
  flower: 'hp',
  plume: 'atk',
}
/** How many of `keys` a slot's substats can have (an empty one: any main stat) */
const room = (
  keys: readonly SubstatKey[],
  slotKey: ArtifactSlotKey,
  piece: RatedGear['slots'][ArtifactSlotKey]
) => {
  const main = piece?.mainStatKey ?? MAINS[slotKey]
  return keys.filter((key) => key !== main).length
}

/** The useful rolls of a tier's `i`th piece, with room for `eligible` stats that count */
function tierPiece(
  tier: RatingTier,
  i: number,
  eligible: number,
  fourStar: boolean
) {
  if (!eligible) return 0
  const { pieceRolls, pieces, ...most } = KQM_TIERS[tier]
  const { lines, ups } = pieces?.[i] ?? most
  const upgrades = pieceRolls - 4 - (fourStar ? KQM_FOUR_STAR_ROLLS_LESS : 0)
  return (
    (Math.min(eligible, lines) + Math.min(upgrades, ups)) *
    (fourStar ? KQM_FOUR_STAR_SCALE : 1)
  )
}

/** Compared as shown: 31.0 rolls reach 31.04 */
const shown = (rolls: number) => Math.round(rolls * 10)
const reaches = (rolls: number, standard: number) =>
  shown(rolls) >= shown(standard)
/** The rolls over a standard (below 0: short of it), likewise */
export const rollsOver = (rolls: number, standard: number) =>
  (shown(rolls) - shown(standard)) / 10
const levelOf = (rolls: number, standards: Record<RatingTier, number>) => {
  const missed = ratingTiers.findIndex((t) => !reaches(rolls, standards[t]))
  return missed < 0 ? ratingTiers.length : missed
}

/** Artifacts by their rolls in the stats that count, against what the standards have there */
export function rateGear(
  { slots, stats }: RatedGear,
  useful: Useful
): GearRating {
  const byStat = useful.keys
    .map((key) => ({ key, rolls: usefulRolls(key, stats[key] ?? 0, useful) }))
    .sort((a, b) => b.rolls - a.rolls)
  const rolls = byStat.reduce((sum, stat) => sum + stat.rolls, 0)
  const isFourStar = (slotKey: ArtifactSlotKey) => slots[slotKey]?.rarity === 4
  const four = allArtifactSlotKeys.filter(isFourStar).length
  const tier = (key: RatingTier) =>
    within(
      (keys) =>
        allArtifactSlotKeys.reduce(
          (sum, slotKey, i) =>
            sum +
            tierPiece(
              key,
              i,
              room(keys, slotKey, slots[slotKey]),
              isFourStar(slotKey)
            ),
          0
        ),
      useful
    )
  const standards = {
    kqms: within(
      (keys) =>
        (keys.length * KQM_FIXED_ROLLS +
          Math.min(
            allArtifactSlotKeys.reduce(
              (sum, slotKey) =>
                sum + room(keys, slotKey, slots[slotKey]) * KQM_PIECE_CAP,
              0
            ),
            KQM_ROLLS - four * KQM_FOUR_STAR_ROLLS_LESS
          )) *
        (1 - (four * (1 - KQM_FOUR_STAR_SCALE)) / allArtifactSlotKeys.length),
      useful
    ),
    casual: tier('casual'),
    good: tier('good'),
    great: tier('great'),
    top: tier('top'),
  }
  return {
    rolls,
    level: levelOf(rolls, standards),
    byStat,
    standards,
    equipped: Object.values(slots).filter(Boolean).length,
  }
}

/** One piece, against an even share of each tier's five */
export function ratePiece(art: RatedArtifact, useful: Useful): PieceRating {
  const rolls = art.substats.reduce(
    (sum, { key, accurateValue }) =>
      key && useful.keys.includes(key)
        ? sum + usefulRolls(key, accurateValue, useful)
        : sum,
    0
  )
  const share = (tier: RatingTier) =>
    within(
      (keys) =>
        allArtifactSlotKeys.reduce(
          (sum, _, i) =>
            sum +
            tierPiece(tier, i, room(keys, art.slotKey, art), art.rarity === 4),
          0
        ) / allArtifactSlotKeys.length,
      useful
    )
  return {
    rolls,
    level: room(useful.keys, art.slotKey, art)
      ? levelOf(rolls, {
          casual: share('casual'),
          good: share('good'),
          great: share('great'),
          top: share('top'),
        })
      : 0,
  }
}

/** How a member's artifacts are rated with the stats that count for it */
export function ratingBy({
  keys,
  limits,
  by,
}: MemberSubstats): GearRatingContextObj {
  const useful: Useful = {
    keys,
    limits: objMap(limits, (max, key) => asShown(key, max!)),
  }
  return {
    by,
    counts: new Set(keys),
    limits: useful.limits,
    rate: (gear) =>
      rateGear('slots' in gear ? gear : artifactGear(gear), useful),
    ratePiece: (art) => ratePiece(art, useful),
  }
}
