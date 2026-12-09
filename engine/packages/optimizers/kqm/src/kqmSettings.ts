import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  kqmStandardOf,
  kqmTierModelOf,
  sameKqmStandard,
} from '@genshin-optimizer/gi/solver'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { KqmResult } from './kqmTypes'

/**
 * The standard (Wanderlust Invocation) 5★ characters: most players have a few of their
 * constellations, from lost 50/50s and the free constellation event
 */
const STANDARD_FIVE_STARS: ReadonlySet<CharacterKey> = new Set([
  'Jean',
  'Diluc',
  'Mona',
  'Keqing',
  'Qiqi',
  'Tighnari',
  'Dehya',
  'YumemizukiMizuki',
])

/**
 * The limited 5★ characters of the free constellation event ("To Temper Thyself and Journey Far",
 * its Season 5 roster from Version 7.0): one constellation of one of them is free
 */
const FREE_CONSTELLATION_FIVE_STARS: ReadonlySet<CharacterKey> = new Set([
  'Klee',
  'Albedo',
  'Nilou',
  'Baizhu',
  'HuTao',
  'YaeMiko',
  'Xiao',
  'KamisatoAyaka',
  'Shenhe',
  'Ganyu',
  'Wanderer',
  'Cyno',
  'AratakiItto',
  'SangonomiyaKokomi',
  'KamisatoAyato',
  'Yoimiya',
  'Tartaglia',
  'Eula',
  'Lyney',
  'Wriothesley',
  'Navia',
  'Xianyun',
  'Chiori',
  'Sigewinne',
  'Clorinde',
  'Emilie',
])

/**
 * The constellation a KQM build uses unless the team sets one, independent of the saved
 * character: 4★ C6; the Traveler C6 (its constellations are free in the game); standard 5★ C2;
 * the free constellation event's limited 5★ C1; other 5★ C0
 */
export const kqmConstellation = (key: CharacterKey): 0 | 1 | 2 | 6 =>
  getCharStat(key).rarity === 4 ||
  (allTravelerKeys as readonly string[]).includes(key)
    ? 6
    : STANDARD_FIVE_STARS.has(key)
      ? 2
      : FREE_CONSTELLATION_FIVE_STARS.has(key)
        ? 1
        : 0

/** The constellation a KQM build uses: the team's own choice, else the KQM standard */
export const kqmMemberConstellation = (
  key: CharacterKey,
  kqm: Pick<TeamOptKqm, 'constellations'> | undefined
): number => kqm?.constellations?.[key] ?? kqmConstellation(key)

/** The members' talent levels: as set, else 10/10/10 (KQM Standards since 2026-11; 9 is the other choice) */
export const KQM_TALENT_DEFAULT = 10

export const kqmTalentLevel = (
  kqm: Pick<TeamOptKqm, 'talents'> | undefined
): 9 | 10 => kqm?.talents ?? KQM_TALENT_DEFAULT

/**
 * Whether a result's builds were made for another artifact standard than `kqm` sets (a run saved
 * before the tiers: its higher standards placed rolls no set of artifacts can have)
 */
export const kqmResultStandardChanged = (
  result: Pick<KqmResult, 'builds' | 'optimized' | 'tiers'>,
  kqm: Pick<TeamOptKqm, 'standard' | 'memberStandards'> | undefined
) =>
  result.optimized.some((ck) => {
    const build = result.builds[ck]
    if (!build) return false
    const standard = kqmStandardOf(build.standard)
    // (a tier's build from an older model: its rolls are not what the tier gives now)
    if (standard !== 'kqms' && (result.tiers ?? 1) < kqmTierModelOf(standard))
      return true
    return !sameKqmStandard(standard, kqmMemberStandard(ck, kqm))
  })

/** A member's artifact standard: its own when set per member, else the team's */
export const kqmMemberStandard = (
  key: CharacterKey,
  kqm: Pick<TeamOptKqm, 'standard' | 'memberStandards'> | undefined
): KqmStandard => kqmStandardOf(kqm?.memberStandards?.[key] ?? kqm?.standard)

/** A valid total ER target: finite and at least 100%. */
export const kqmHasEnergyRequirement = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 100

/** A member's total ER target until one is set in KQM Setup: 100%, i.e. no requirement */
export const KQM_ER_DEFAULT = 100

/** A member's total ER target: the one set in KQM Setup, else `KQM_ER_DEFAULT` */
export const kqmEnergyRequirement = (
  kqm: Pick<TeamOptKqm, 'energyRecharge'> | undefined,
  characterKey: CharacterKey
): number => {
  const value = kqm?.energyRecharge?.[characterKey]
  return kqmHasEnergyRequirement(value) ? value : KQM_ER_DEFAULT
}
