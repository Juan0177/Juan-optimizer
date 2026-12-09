import type {
  KqmCustomStandard,
  KqmOwnRolls,
  KqmRollLimit,
  KqmStandardKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allKqmStandardKeys,
  allSubstatKeys,
  kqmCustomMaxRolls,
  kqmCustomRollRange,
  kqmCustomValue,
  kqmOwnRollsValue,
} from '@genshin-optimizer/gi/consts'

/** Rolls placed freely on top of the fixed ones (KQMS) */
export const KQM_ROLLS = 20

/** KQMS: distributed rolls a stat may get per piece whose main stat is not that stat */
export const KQM_PIECE_CAP = 2

/** Fixed rolls of every substat (KQMS) */
export const KQM_FIXED_ROLLS = 2

export const KQM_STANDARDS = allKqmStandardKeys

/**
 * A named standard, or Custom: each substat's rolls as the player sets them (`KqmOwnRolls`).
 * Saved before that, Custom was how many of the set's 45 rolls land on wanted stats, or that with
 * more set (`KqmCustomStandard`: 3-liners, highest rolls, each substat's wanted rolls).
 */
export type KqmStandard =
  | KqmStandardKey
  | number
  | KqmCustomStandard
  | KqmOwnRolls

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
  /**
   * Custom: each piece's wanted rolls split into lines and upgrades as the build wants them (any
   * split the game makes: 7 of a 9-roll piece as 2 lines and 5 upgrades, or 3 and 4)
   */
  free?: true
  /** Custom: the wanted rolls a substat must get (lines and upgrades placed on it) */
  limits?: Partial<Record<SubstatKey, KqmRollLimit>>
  /** Custom: each substat's rolls, as set (none placed by the search) */
  own?: Partial<Record<SubstatKey, number>>
}

/**
 * The tiers' model: a run made with an older one is out of date (2: random rolls only on stats the
 * build does not use, Casual, Good and Great re-split; 3: Good 31 and Great 36 wanted rolls; 4:
 * Custom's pieces split as the build wants)
 */
export const KQM_TIER_MODEL = 4

/** The model a standard's rolls last changed in: a run made with an older one is out of date */
export const kqmTierModelOf = (standard: KqmStandard) =>
  typeof standard !== 'string'
    ? 4
    : standard === 'good' || standard === 'great'
      ? 3
      : 2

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

const customTiers = new Map<string, KqmTier>()

/**
 * Custom: `rolls` of the set's 45 (9 a piece; 40 and 8 for 3-liners) on wanted stats, an even
 * share a piece (the flower's first for what does not divide by 5), each piece's share split into
 * lines and upgrades on them as the build wants (`free`; `pieces` holds the tiers' split, which
 * a 4★ piece's 2 fewer upgrades come off); the rest random. Custom's own rolls: Top's pieces
 * holding each substat's rolls as set (`own`).
 */
export function kqmCustomTier(
  custom: number | KqmCustomStandard | KqmOwnRolls
): KqmTier {
  const id = kqmStandardId(custom)
  let tier = customTiers.get(id)
  if (tier) return tier
  if (typeof custom === 'object' && 'subs' in custom)
    tier = {
      ...KQM_TIERS.top,
      own: custom.subs,
      ...(custom.highest && { highest: true }),
    }
  else {
    const { rolls, liners, highest, limits } =
      typeof custom === 'number' ? { rolls: custom } : custom
    tier = {
      ...spreadTier(rolls, liners === 3 ? 8 : 9),
      free: true,
      ...(highest && { highest }),
      ...(limits && { limits }),
    }
  }
  if (customTiers.size > 256) customTiers.clear()
  customTiers.set(id, tier)
  return tier
}

function spreadTier(wanted: number, pieceRolls = 9): KqmTier {
  const pieces = [0, 1, 2, 3, 4].map((i) => {
    const w = Math.floor(wanted / 5) + (i < wanted % 5 ? 1 : 0)
    const lines = w >= pieceRolls ? 4 : Math.min(3, Math.ceil(w / 2))
    return { lines, ups: w - lines }
  })
  return {
    pieceRolls,
    lines: Math.max(...pieces.map((p) => p.lines)),
    ups: Math.max(...pieces.map((p) => p.ups)),
    pieces,
  }
}

/** A standard's tier (undefined: KQMS) */
export const kqmTier = (standard?: KqmStandard): KqmTier | undefined =>
  typeof standard === 'number' || typeof standard === 'object'
    ? kqmCustomTier(standard)
    : standard && standard !== 'kqms'
      ? KQM_TIERS[standard]
      : undefined

/**
 * A Custom standard saved as wanted rolls, in full (its rolls alone as one with nothing else set);
 * none for the others
 */
export const kqmCustomOf = (
  standard: KqmStandard
): KqmCustomStandard | undefined =>
  typeof standard === 'number'
    ? { rolls: standard }
    : typeof standard === 'object' && !('subs' in standard)
      ? standard
      : undefined

/** Custom's own rolls of each substat; none for the other standards */
export const kqmOwnOf = (standard: KqmStandard): KqmOwnRolls | undefined =>
  typeof standard === 'object' && 'subs' in standard ? standard : undefined

const clampRolls = (rolls: number, liners?: number) =>
  Math.min(
    kqmCustomMaxRolls(liners),
    Math.max(KQM_CUSTOM_ROLLS.min, Math.round(rolls))
  )

/** A standard as set (absent or unknown: KQMS; Custom's rolls within its range) */
export function kqmStandardOf(standard?: unknown): KqmStandard {
  if (typeof standard === 'number' && Number.isFinite(standard))
    return clampRolls(standard)
  if (typeof standard === 'object' && standard !== null) {
    if ('subs' in standard) return kqmOwnRollsValue(standard) ?? 'kqms'
    const { rolls, liners } = standard as Partial<KqmCustomStandard>
    return (
      (typeof rolls === 'number' &&
        Number.isFinite(rolls) &&
        kqmCustomValue({ ...standard, rolls: clampRolls(rolls, liners) })) ||
      'kqms'
    )
  }
  return (KQM_STANDARDS as readonly unknown[]).includes(standard)
    ? (standard as KqmStandardKey)
    : 'kqms'
}

/** A standard as text, the same for the same standard (a Custom one's settings in a set order) */
export function kqmStandardId(standard: KqmStandard): string {
  if (typeof standard !== 'object') return String(standard)
  if ('subs' in standard)
    return `own:${allSubstatKeys
      .filter((k) => standard.subs[k])
      .map((k) => `${k}${standard.subs[k]}`)
      .join(',')}${standard.highest ? '/max' : ''}`
  const { rolls, liners, highest, limits } = standard
  const set = allSubstatKeys
    .filter((k) => limits?.[k])
    .map((k) => `${k}:${limits![k]!.min ?? ''}-${limits![k]!.max ?? ''}`)
  return `${rolls}${liners === 3 ? '/3' : ''}${highest ? '/max' : ''}${
    set.length ? `/${set.join(',')}` : ''
  }`
}

/** Whether two standards are the same */
export const sameKqmStandard = (a: KqmStandard, b: KqmStandard) =>
  kqmStandardId(a) === kqmStandardId(b)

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
