import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import { getCharStat, getWeaponStat } from './allStats'

/** The 5★ characters of the standard banner (Wanderlust Invocation) */
export const STANDARD_FIVE_STARS: ReadonlySet<CharacterKey> = new Set([
  'Jean',
  'Diluc',
  'Mona',
  'Keqing',
  'Qiqi',
  'Tighnari',
  'Dehya',
  'YumemizukiMizuki',
])

/** The 5★ weapons of the standard banner */
export const STANDARD_FIVE_STAR_WEAPONS: readonly WeaponKey[] = [
  'AmosBow',
  'AquilaFavonia',
  'LostPrayerToTheSacredWinds',
  'PrimordialJadeWingedSpear',
  'SkywardAtlas',
  'SkywardBlade',
  'SkywardHarp',
  'SkywardPride',
  'SkywardSpine',
  'WolfsGravestone',
]

/** The 5★ characters and weapons the game gives everyone */
const FREE_FIVE_STARS: ReadonlySet<string> = new Set<CharacterKey | WeaponKey>([
  ...allTravelerKeys,
  'Aloy',
  'ExaiphanesBlade',
])

/** A 5★ character from its own event banner: not the standard banner's, nor a free one */
export const isLimitedCharacter = (key: CharacterKey) =>
  getCharStat(key).rarity === 5 &&
  !STANDARD_FIVE_STARS.has(key) &&
  !FREE_FIVE_STARS.has(key)

/** A 5★ weapon from an event banner: not the standard banner's, nor a free one */
export const isLimitedWeapon = (key: WeaponKey) =>
  getWeaponStat(key).rarity === 5 &&
  !STANDARD_FIVE_STAR_WEAPONS.includes(key) &&
  !FREE_FIVE_STARS.has(key)
