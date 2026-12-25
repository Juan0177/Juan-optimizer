import type { RarityKey } from './common'

export const allArtifactSetKeys = [
  'ADayCarvedFromRisingWinds',
  'Adventurer',
  'ArchaicPetra',
  'AubadeOfMorningstarAndMoon',
  'Berserker',
  'BlizzardStrayer',
  'BloodstainedChivalry',
  'BraveHeart',
  'CelestialGift',
  'CrimsonWitchOfFlames',
  'DeepwoodMemories',
  'DefendersWill',
  'DesertPavilionChronicle',
  'DisenchantmentInDeepShadow',
  'EchoesOfAnOffering',
  'EmblemOfSeveredFate',
  'FinaleOfTheDeepGalleries',
  'FlowerOfParadiseLost',
  'FragmentOfHarmonicWhimsy',
  'Gambler',
  'GildedDreams',
  'GladiatorsFinale',
  'GoldenTroupe',
  'HeartOfDepth',
  'HeartOfTheFurnace',
  'HuskOfOpulentDreams',
  'Instructor',
  'Lavawalker',
  'LegacyOfTheFirstChronicle',
  'LongNightsOath',
  'LuckyDog',
  'MaidenBeloved',
  'MarechausseeHunter',
  'MartialArtist',
  'NightOfTheSkysUnveiling',
  'NighttimeWhispersInTheEchoingWoods',
  'NoblesseOblige',
  'NymphsDream',
  'ObsidianCodex',
  'OceanHuedClam',
  'PaleFlame',
  'PrayersForDestiny',
  'PrayersForIllumination',
  'PrayersForWisdom',
  'PrayersToSpringtime',
  'PreludeOfTheKingfisherCanopy',
  'ResolutionOfSojourner',
  'RetracingBolide',
  'ScarletProof',
  'Scholar',
  'ScrollOfTheHeroOfCinderCity',
  'ShimenawasReminiscence',
  'SilkenMoonsSerenade',
  'SongOfDaysPast',
  'TenacityOfTheMillelith',
  'TheExile',
  'ThunderingFury',
  'Thundersoother',
  'TinyMiracle',
  'TravelingDoctor',
  'UnfinishedReverie',
  'VermillionHereafter',
  'ViridescentVenerer',
  'VourukashasGlow',
  'WanderersTroupe',
] as const
export type ArtifactSetKey = (typeof allArtifactSetKeys)[number]
/** Every set in release order (the game's set ids): the launch sets first, the newest last */
export const allArtifactSetKeysByRelease: readonly ArtifactSetKey[] = [
  'ResolutionOfSojourner',
  'BraveHeart',
  'DefendersWill',
  'TinyMiracle',
  'Berserker',
  'MartialArtist',
  'Instructor',
  'Gambler',
  'TheExile',
  'Adventurer',
  'LuckyDog',
  'Scholar',
  'TravelingDoctor',
  'BlizzardStrayer',
  'Thundersoother',
  'Lavawalker',
  'MaidenBeloved',
  'GladiatorsFinale',
  'ViridescentVenerer',
  'WanderersTroupe',
  'ThunderingFury',
  'CrimsonWitchOfFlames',
  'NoblesseOblige',
  'BloodstainedChivalry',
  'PrayersForIllumination',
  'PrayersForDestiny',
  'PrayersForWisdom',
  'PrayersToSpringtime',
  'ArchaicPetra',
  'RetracingBolide',
  'HeartOfDepth',
  'TenacityOfTheMillelith',
  'PaleFlame',
  'ShimenawasReminiscence',
  'EmblemOfSeveredFate',
  'HuskOfOpulentDreams',
  'OceanHuedClam',
  'VermillionHereafter',
  'EchoesOfAnOffering',
  'DeepwoodMemories',
  'GildedDreams',
  'DesertPavilionChronicle',
  'FlowerOfParadiseLost',
  'NymphsDream',
  'VourukashasGlow',
  'MarechausseeHunter',
  'GoldenTroupe',
  'SongOfDaysPast',
  'NighttimeWhispersInTheEchoingWoods',
  'FragmentOfHarmonicWhimsy',
  'UnfinishedReverie',
  'ScrollOfTheHeroOfCinderCity',
  'ObsidianCodex',
  'LongNightsOath',
  'FinaleOfTheDeepGalleries',
  'NightOfTheSkysUnveiling',
  'SilkenMoonsSerenade',
  'AubadeOfMorningstarAndMoon',
  'ADayCarvedFromRisingWinds',
  'CelestialGift',
  'DisenchantmentInDeepShadow',
  'ScarletProof',
  'HeartOfTheFurnace',
  'LegacyOfTheFirstChronicle',
  'PreludeOfTheKingfisherCanopy',
]

/** Sets other tools key by their official names, as ours */
const SET_KEY_ALIASES: Partial<Record<string, ArtifactSetKey>> = {
  EpochalAdvent: 'LegacyOfTheFirstChronicle',
  EmpyreanSojourn: 'PreludeOfTheKingfisherCanopy',
}

/** The set another tool's key means; undefined for one this version doesn't know */
export function artifactSetKeyOf(written: string): ArtifactSetKey | undefined {
  const key = SET_KEY_ALIASES[written] ?? written
  return allArtifactSetKeys.find((setKey) => setKey === key)
}

/** Every key a set is written as: ours, and its official name where that is another one */
export const writtenSetKeysOf = (setKey: ArtifactSetKey): string[] => [
  setKey,
  ...Object.keys(SET_KEY_ALIASES).filter(
    (written) => SET_KEY_ALIASES[written] === setKey
  ),
]

/** The set's official English name as a key, which other tools read */
export const officialSetKeyOf = (setKey: ArtifactSetKey): string =>
  writtenSetKeysOf(setKey).at(-1)!

export const allArtifactSlotKeys = [
  'flower',
  'plume',
  'sands',
  'goblet',
  'circlet',
] as const
export type ArtifactSlotKey = (typeof allArtifactSlotKeys)[number]

export const artMaxLevel: Record<RarityKey, number> = {
  1: 4,
  2: 4,
  3: 12,
  4: 16,
  5: 20,
} as const

export const artSubstatRollData: Record<
  RarityKey,
  { low: number; high: number; numUpgrades: number }
> = {
  1: { low: 0, high: 0, numUpgrades: 1 },
  2: { low: 0, high: 1, numUpgrades: 2 },
  3: { low: 1, high: 2, numUpgrades: 3 },
  4: { low: 2, high: 3, numUpgrades: 4 },
  5: { low: 3, high: 4, numUpgrades: 5 },
} as const

export const artifactSandsStatKeys = [
  'hp_',
  'def_',
  'atk_',
  'eleMas',
  'enerRech_',
] as const

export const artifactGobletStatKeys = [
  'hp_',
  'def_',
  'atk_',
  'eleMas',
  'physical_dmg_',
  'anemo_dmg_',
  'geo_dmg_',
  'electro_dmg_',
  'hydro_dmg_',
  'pyro_dmg_',
  'cryo_dmg_',
  'dendro_dmg_',
] as const

export const artifactCircletStatKeys = [
  'hp_',
  'def_',
  'atk_',
  'eleMas',
  'critRate_',
  'critDMG_',
  'heal_',
] as const

export const artSlotMainKeys = {
  flower: ['hp'] as readonly MainStatKey[],
  plume: ['atk'] as readonly MainStatKey[],
  sands: artifactSandsStatKeys as readonly MainStatKey[],
  goblet: artifactGobletStatKeys as readonly MainStatKey[],
  circlet: artifactCircletStatKeys as readonly MainStatKey[],
} as const

export const allMainStatKeys = [
  'hp',
  'hp_',
  'atk',
  'atk_',
  'def_',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
  'physical_dmg_',
  'anemo_dmg_',
  'geo_dmg_',
  'electro_dmg_',
  'hydro_dmg_',
  'pyro_dmg_',
  'cryo_dmg_',
  'dendro_dmg_',
  'heal_',
] as const
export const allSubstatKeys = [
  'hp',
  'hp_',
  'atk',
  'atk_',
  'def',
  'def_',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
] as const
export type MainStatKey = (typeof allMainStatKeys)[number]
export type SubstatKey = (typeof allSubstatKeys)[number]

// GO currently only support 3-5 star artifacts
export const allArtifactRarityKeys = [5, 4, 3] as const
export type ArtifactRarity = (typeof allArtifactRarityKeys)[number]

const allArtifactSetCount = [1, 2, 3, 4, 5] as const
export type SetNum = (typeof allArtifactSetCount)[number]

export const allMainSubStatKeys = Array.from(
  new Set([...allSubstatKeys, ...allMainStatKeys] as const)
)
export type MainSubStatKey = (typeof allMainSubStatKeys)[number]

/**
 * KQM mode's artifact standards, weakest first: Casual, KQM Standards' own, then tiers up to the
 * best artifacts the game can make (Good, Great, Top, Perfect)
 */
export const allKqmStandardKeys = [
  'casual',
  'kqms',
  'good',
  'great',
  'top',
  'perfect',
] as const
export type KqmStandardKey = (typeof allKqmStandardKeys)[number]
/** KQM mode's Custom standard: how many of the set's 45 rolls land on wanted stats */
export const kqmCustomRollRange = { min: 10, max: 45 } as const

/** A Custom standard's wanted rolls on one substat: at least `min`, at most `max` (alike: exactly) */
export interface KqmRollLimit {
  min?: number
  max?: number
}

/**
 * KQM mode's Custom standard with more than its wanted rolls: pieces that start with 3 lines (a
 * roll less each, 40 in all), every roll at its highest value, and the wanted rolls each substat
 * must get. One with none of them is saved as its rolls alone.
 */
export interface KqmCustomStandard {
  rolls: number
  liners?: 3
  highest?: true
  limits?: Partial<Record<SubstatKey, KqmRollLimit>>
}

/** A Custom standard's most wanted rolls: all of the set's (5 pieces of 9 rolls, or 8 as 3-liners) */
export const kqmCustomMaxRolls = (liners?: number) => (liners === 3 ? 40 : 45)

/** The most rolls one substat can get: a line and every upgrade on each of the five pieces */
export const kqmLimitMax = 30

/**
 * KQM mode's Custom standard: each substat's rolls on the five artifacts, as the player sets
 * them (KQM searches the sets, main stats and weapons around them), every roll at the average or
 * the highest value
 */
export interface KqmOwnRolls {
  subs: Partial<Record<SubstatKey, number>>
  highest?: true
}

/** Custom's most rolls in all: five 5★ pieces of 9 */
export const kqmOwnRollsMax = 45

const wholeIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined

/**
 * A saved Custom standard (its rolls, or the full one), checked: whole numbers in range, a limit
 * whose least is above its most dropped, a least of 0 left out
 */
export function kqmCustomValue(
  value: unknown
): number | KqmCustomStandard | KqmOwnRolls | undefined {
  if (typeof value !== 'object' || value === null)
    return wholeIn(value, kqmCustomRollRange.min, kqmCustomRollRange.max)
  if ('subs' in value) return kqmOwnRollsValue(value)
  const { rolls, liners, highest, limits } = value as Record<string, unknown>
  const three = liners === 3
  const wanted = wholeIn(
    rolls,
    kqmCustomRollRange.min,
    kqmCustomMaxRolls(three ? 3 : 4)
  )
  if (wanted === undefined) return undefined
  const kept: Partial<Record<SubstatKey, KqmRollLimit>> = {}
  if (typeof limits === 'object' && limits !== null)
    for (const [key, limit] of Object.entries(limits)) {
      if (!allSubstatKeys.includes(key as SubstatKey)) continue
      const { min, max } = (limit ?? {}) as Record<string, unknown>
      const least = wholeIn(min, 1, kqmLimitMax)
      const most = wholeIn(max, 0, kqmLimitMax)
      if (least === undefined && most === undefined) continue
      if (least !== undefined && most !== undefined && least > most) continue
      kept[key as SubstatKey] = {
        ...(least !== undefined && { min: least }),
        ...(most !== undefined && { max: most }),
      }
    }
  const any = Object.keys(kept).length > 0
  if (!three && highest !== true && !any) return wanted
  return {
    rolls: wanted,
    ...(three && { liners: 3 as const }),
    ...(highest === true && { highest: true as const }),
    ...(any && { limits: kept }),
  }
}

/**
 * Saved Custom rolls, checked: each substat's a whole number up to `kqmLimitMax` (none kept at
 * 0), at most `kqmOwnRollsMax` in all
 */
export function kqmOwnRollsValue(value: unknown): KqmOwnRolls | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { subs, highest } = value as Record<string, unknown>
  if (typeof subs !== 'object' || subs === null) return undefined
  const kept: Partial<Record<SubstatKey, number>> = {}
  let total = 0
  for (const key of allSubstatKeys) {
    const n = (subs as Record<string, unknown>)[key]
    if (n === undefined || n === 0) continue
    const rolls = wholeIn(n, 1, kqmLimitMax)
    if (rolls === undefined) return undefined
    kept[key] = rolls
    total += rolls
  }
  if (total > kqmOwnRollsMax) return undefined
  return { subs: kept, ...(highest === true && { highest: true as const }) }
}
