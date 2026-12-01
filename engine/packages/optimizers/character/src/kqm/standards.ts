import type { KqmStandardKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allKqmStandardKeys,
  kqmCustomRollRange,
} from '@genshin-optimizer/gi/consts'

/** Rolls placed freely on top of the fixed ones (KQMS) */
export const KQM_ROLLS = 20

/** KQMS: distributed rolls a stat may get per piece whose main stat is not that stat */
export const KQM_PIECE_CAP = 2

/** Fixed rolls of every substat (KQMS) */
export const KQM_FIXED_ROLLS = 2

export const KQM_STANDARDS = allKqmStandardKeys

/** A named standard, or Custom: how many of the set's 45 rolls land on wanted stats */
export type KqmStandard = KqmStandardKey | number

/** Custom's range of wanted rolls */
export const KQM_CUSTOM_ROLLS = kqmCustomRollRange

/**
 * A tier's five artifacts, each modelled as the game makes them: 4 lines (substats other than its
 * main stat, each 1 roll) and upgrades (5 at +20; 4 when it started with 3 lines). Of each
 * piece's lines, `lines` are on stats the build wants and the rest random, on stats it does not use
 * (spread evenly over them; on the others only when too few are left); of its upgrades, `ups` land
 * on those wanted lines and the rest on its random lines. So a tier's wanted rolls are all the rolls
 * that help: Casual 20, Good 31, Great 36, Top 45. `highest`: every roll at its highest value
 * instead of the average.
 */
export interface KqmTier {
  /** A piece's rolls: its 4 lines and its upgrades */
  pieceRolls: number
  lines: number
  ups: number
  highest?: boolean
  /** Custom: each piece's own wanted lines and upgrades (flower to circlet) */
  pieces?: readonly { lines: number; ups: number }[]
}

/**
 * The tiers' model: a run made with an older one is out of date (2: random rolls only on stats the
 * build does not use, Casual, Good and Great re-split; 3: Good 31 and Great 36 wanted rolls)
 */
export const KQM_TIER_MODEL = 3

/** The model a standard's rolls last changed in: a run made with an older one is out of date */
export const kqmTierModelOf = (standard: KqmStandard) =>
  standard === 'good' || standard === 'great' ? KQM_TIER_MODEL : 2

export const KQM_TIERS: Record<Exclude<KqmStandardKey, 'kqms'>, KqmTier> = {
  // (an artifact of average luck: 2 useful lines, half its upgrades on them; 20 useful rolls)
  casual: { pieceRolls: 8, lines: 2, ups: 2 },
  // (upgrades land on a piece's own lines, so with 4 useful lines all 5 are: Good and Great keep a
  // line on a stat the build does not use, 3 or 4 upgrades on the others, one more on the flower;
  // up to about 230 and 260 CV with a crit circlet)
  good: spreadTier(31),
  great: spreadTier(36),
  top: { pieceRolls: 9, lines: 4, ups: 5 },
  perfect: { pieceRolls: 9, lines: 4, ups: 5, highest: true },
}

const customTiers = new Map<number, KqmTier>()

/**
 * Custom: `wanted` of the set's 45 rolls (9 a piece) on wanted stats, an even share a piece (the
 * flower's first for what does not divide by 5), each piece's share half lines (rounded up, at
 * most 3 below 9: 4 useful lines make all 5 upgrades useful) and the rest upgrades on them, as the
 * tiers split theirs (4 is 2 lines and 2 upgrades, 7 is 3 and 4, 8 is 3 and 5, 9 is 4 and 5); the
 * rest random
 */
export function kqmCustomTier(wanted: number): KqmTier {
  let tier = customTiers.get(wanted)
  if (!tier) {
    tier = spreadTier(wanted)
    customTiers.set(wanted, tier)
  }
  return tier
}

function spreadTier(wanted: number): KqmTier {
  const pieces = [0, 1, 2, 3, 4].map((i) => {
    const w = Math.floor(wanted / 5) + (i < wanted % 5 ? 1 : 0)
    const lines = w >= 9 ? 4 : Math.min(3, Math.ceil(w / 2))
    return { lines, ups: w - lines }
  })
  return {
    pieceRolls: 9,
    lines: Math.max(...pieces.map((p) => p.lines)),
    ups: Math.max(...pieces.map((p) => p.ups)),
    pieces,
  }
}

/** A standard's tier (undefined: KQMS) */
export const kqmTier = (standard?: KqmStandard): KqmTier | undefined =>
  typeof standard === 'number'
    ? kqmCustomTier(standard)
    : standard && standard !== 'kqms'
      ? KQM_TIERS[standard]
      : undefined

/** A standard as set (absent or unknown: KQMS; Custom's rolls within its range) */
export const kqmStandardOf = (standard?: unknown): KqmStandard =>
  typeof standard === 'number' && Number.isFinite(standard)
    ? Math.min(
        KQM_CUSTOM_ROLLS.max,
        Math.max(KQM_CUSTOM_ROLLS.min, Math.round(standard))
      )
    : (KQM_STANDARDS as readonly unknown[]).includes(standard)
      ? (standard as KqmStandardKey)
      : 'kqms'

/** Main stats kept after the screening of a set's main stats, then searched with refined rolls */
export const MAINS_SEARCHED = 6

/** Published five-star average-roll scalars (KQMS 3.0). Percent stats use fractions, as the calculation graph expects. */
export const KQM_SUBSTAT_ROLLS: Record<SubstatKey, number> = {
  hp_: 0.0496,
  hp: 253.94,
  atk_: 0.0496,
  atk: 16.54,
  def_: 0.062,
  def: 19.68,
  eleMas: 19.82,
  critRate_: 0.0331,
  critDMG_: 0.0662,
  enerRech_: 0.0551,
}

export const subRoll = (key: SubstatKey) => KQM_SUBSTAT_ROLLS[key]

/** A five-star roll's highest value (the game's top tier) */
export const KQM_SUBSTAT_MAX: Record<SubstatKey, number> = {
  hp_: 0.0583,
  hp: 298.75,
  atk_: 0.0583,
  atk: 19.45,
  def_: 0.0729,
  def: 23.15,
  eleMas: 23.31,
  critRate_: 0.0389,
  critDMG_: 0.0777,
  enerRech_: 0.0648,
}

/** A roll's value in a standard (a 5★ one: a tier's rolls count 4★ pieces' at 0.8 already) */
export const kqmRollValue = (key: SubstatKey, standard?: KqmStandard) =>
  (kqmTier(standard)?.highest ? KQM_SUBSTAT_MAX : KQM_SUBSTAT_ROLLS)[key]
