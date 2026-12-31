import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys, signatureWeapons } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import type { KqmWeapon } from './kqmTypes'
import { KQM_THREE_STARS, kqmWeaponSource } from './kqmWeaponSources'

export function kqmWeaponData(
  weapon: KqmWeapon,
  characterKey: CharacterKey
): ICachedWeapon {
  return {
    id: `kqm:${weapon.key}`,
    key: weapon.key,
    level: 90,
    ascension: 6,
    refinement: weapon.refinement as ICachedWeapon['refinement'],
    location: characterKey as ICachedWeapon['location'],
    lock: false,
  }
}

/** Weapons that are not in the game (Genshin Optimizer's April Fools catalyst): never offered */
export const KQM_NOT_IN_GAME: readonly WeaponKey[] = ['QuantumCatalyst']

const kqmOfType = (characterKey: CharacterKey) => {
  const type = getCharWeaponType(characterKey)
  return (allWeaponKeys as readonly WeaponKey[]).filter((key) => {
    const stat = getWeaponStat(key)
    return (
      stat?.weaponType === type &&
      !KQM_NOT_IN_GAME.includes(key) &&
      ((stat?.rarity ?? 0) >= 4 || KQM_THREE_STARS.includes(key))
    )
  })
}

/**
 * The weapons a member's builds are locked to, those of its type: its signature at the refinement
 * chosen (`TeamOptKqm.signature`), else `TeamOptKqm.lockedWeapons`', each at its refinement there
 * (else the weapon's); undefined: none
 */
export function kqmLockedWeapons(
  characterKey: CharacterKey,
  kqm: TeamOptKqm = defaultTeamOptKqm
): KqmWeapon[] | undefined {
  const ofType = kqmOfType(characterKey)
  const sig = signatureWeapons[characterKey]
  const sigRefinement = kqm.signature?.[characterKey]
  if (sig && sigRefinement && ofType.includes(sig))
    return [{ key: sig, refinement: sigRefinement }]
  const locked = (kqm.lockedWeapons?.[characterKey] ?? [])
    .filter(({ key }) => ofType.includes(key))
    .map(({ key, refinement }) => ({
      key,
      refinement: refinement ?? kqmRefinement(key, kqm),
    }))
  return locked.length ? locked : undefined
}

/**
 * The weapons a member may get: every 4★ and 5★ of its type, plus the 3★ Harbinger of Dawn,
 * Slingshot, Thrilling Tales of Dragon Slayers and Black Tassel (`KQM_THREE_STARS`), at the
 * settings' refinement; a locked member only its locked ones. `all`: every weapon of its type,
 * locked or not.
 */
export function kqmWeapons(
  characterKey: CharacterKey,
  kqm: TeamOptKqm = defaultTeamOptKqm,
  { all = false }: { all?: boolean } = {}
): KqmWeapon[] {
  const locked = !all && kqmLockedWeapons(characterKey, kqm)
  if (locked)
    return locked.sort((a, b) => weaponOrder(a.key) - weaponOrder(b.key))
  const ofType = kqmOfType(characterKey)
  const excluded = kqmExcludedWeapons(kqm)
  for (const [key, who] of Object.entries(kqm.excludedWeaponMembers ?? {}))
    if (who?.includes(characterKey)) excluded.add(key as WeaponKey)
  // (its signature left out: `TeamOptKqm.signature` 0)
  const sig = signatureWeapons[characterKey]
  if (sig && kqm.signature?.[characterKey] === 0) excluded.add(sig)
  const allowed = ofType.filter((key) => !excluded.has(key))
  return (
    (all ? ofType : allowed)
      // free weapons (and the 3★) first, then 4★ wish and shop ones, then 5★ standard, then 5★
      // event wish
      .sort((a, b) => weaponOrder(a) - weaponOrder(b))
      .map((key) => ({ key, refinement: kqmRefinement(key, kqm) }))
  )
}

const weaponOrder = (key: WeaponKey) => {
  const group = kqmWeaponGroup(key)
  return group === 'wish5'
    ? 3
    : group === 'standard5'
      ? 2
      : group === 'wish4'
        ? 1
        : 0
}

/**
 * The weapons KQM mode turns on and off together, each with its refinement setting: Battle Pass,
 * 4★ event wish (and Starglitter shop), 5★ standard wish, 5★ event wish. (The standard wish pool's
 * 4★, like the other free ones, are no group: on at R5.)
 */
export type KqmWeaponGroup =
  | 'bp'
  | 'wish4'
  | 'standard4'
  | 'standard5'
  | 'wish5'

export function kqmWeaponGroup(key: WeaponKey): KqmWeaponGroup | undefined {
  const source = kqmWeaponSource(key)
  const five = getWeaponStat(key)?.rarity === 5
  if (source === 'bp') return 'bp'
  if (source === 'standard') return five ? 'standard5' : 'standard4'
  if (source === 'gacha' || source === 'starglitter')
    return five ? 'wish5' : 'wish4'
  return undefined
}

/** The setting a group's refinement is */
export const kqmGroupRefinementKey = {
  bp: 'refinementBp',
  wish4: 'refinement4',
  standard4: 'refinementStandard4',
  standard5: 'refinementStandard5',
  wish5: 'refinement5',
} as const satisfies Record<KqmWeaponGroup, keyof TeamOptKqm>

/** A group's refinement setting (absent: the group's default) */
function groupSetting(group: KqmWeaponGroup, kqm: TeamOptKqm): number {
  switch (group) {
    case 'bp':
      return kqm.refinementBp ?? 1
    case 'wish4':
      return kqm.refinement4
    case 'standard4':
      return kqm.refinementStandard4 ?? 5
    case 'standard5':
      return kqm.refinementStandard5 ?? 1
    case 'wish5':
      return kqm.refinement5
  }
}

/**
 * The refinement a group's weapons are built at among several ticked (one at least): the highest
 * (Battle Pass R1 with R5: built at R5, R1 compared)
 */
export function kqmBuiltRefinement(ticked: readonly number[]): number {
  return Math.max(...ticked)
}

/**
 * The refinement a group's weapons are built at: its setting, else the group's default; with
 * several ticked, the highest
 */
export function kqmGroupRefinement(
  group: KqmWeaponGroup,
  kqm: TeamOptKqm = defaultTeamOptKqm
): number {
  const setting = groupSetting(group, kqm)
  const ticked = kqm.compareRefinements?.[group]
  return ticked?.length ? kqmBuiltRefinement([...ticked, setting]) : setting
}

/**
 * The refinements ticked for a group: the one its builds use (the highest), and any others its
 * weapons are ranked at too for comparison (`TeamOptKqm.compareRefinements`), lowest first
 */
export function kqmGroupRefinements(
  group: KqmWeaponGroup,
  kqm: TeamOptKqm = defaultTeamOptKqm
): number[] {
  return [
    ...new Set([
      ...(kqm.compareRefinements?.[group] ?? []),
      kqmGroupRefinement(group, kqm),
    ]),
  ].sort((a, b) => a - b)
}

/**
 * The refinements a weapon is ranked at besides the one it is built at: the others ticked for its
 * group (none when the weapon has a refinement of its own)
 */
export function kqmCompareRefinements(
  key: WeaponKey,
  kqm: TeamOptKqm = defaultTeamOptKqm
): number[] {
  const group = kqmWeaponGroup(key)
  if (!group || kqm.refinements?.[key]) return []
  const built = kqmRefinement(key, kqm)
  return kqmGroupRefinements(group, kqm).filter((r) => r !== built)
}

/**
 * The refinement a weapon is counted at: as set for it, else by where it comes from (forged,
 * event and fishing weapons R5; one-copy rewards R1), else its group's (Battle Pass, 4★ and 5★
 * standard-wish ones by default R1, R5, R1; event-wish ones the settings' 5★ / 4★ refinement)
 */
export function kqmRefinement(
  key: WeaponKey,
  kqm: TeamOptKqm = defaultTeamOptKqm
): number {
  const own = kqm.refinements?.[key]
  if (own) return own
  switch (kqmWeaponSource(key)) {
    case 'craft':
    case 'event':
    case 'fishing':
      return 5
    case 'quest':
    case 'console':
      return 1
  }
  const group = kqmWeaponGroup(key)
  if (group) return kqmGroupRefinement(group, kqm)
  return getWeaponStat(key)?.rarity === 5 ? kqm.refinement5 : kqm.refinement4
}

/**
 * The weapons KQM mode leaves out: as set, else the default: the event-wish and Starglitter-shop
 * ones, 4★ and 5★, and the standard wish pool's 5★ (in: forged, event, Battle Pass, fishing,
 * quests, Exaiphanes Blade, and the standard wish pool's 4★). A list saved before the standard wish pool was its own
 * (`weaponList` absent) had them off with the wish ones: they are on again (`onSinceList2`).
 */
export function kqmExcludedWeapons(kqm: TeamOptKqm = defaultTeamOptKqm) {
  const saved = kqm.excludedWeapons
  if (!saved) return new Set<WeaponKey>(kqmDefaultExcludedWeapons())
  return new Set<WeaponKey>(
    (kqm.weaponList ?? 1) >= KQM_WEAPON_LIST
      ? saved
      : saved.filter((key) => !onSinceList2(key))
  )
}

/** What a saved weapon list is written for (see `TeamOptKqm.weaponList`) */
export const KQM_WEAPON_LIST = 2

/**
 * On by default since list 2, off before with the wish weapons: the standard wish pool's 4★, and
 * Moonweaver's Dawn (a free copy from a world quest)
 */
const onSinceList2 = (key: WeaponKey) =>
  (kqmWeaponSource(key) === 'standard' && getWeaponStat(key)?.rarity === 4) ||
  key === 'MoonweaversDawn'

/** The groups left out by default (the Battle Pass's is in) */
const offByDefault: readonly KqmWeaponGroup[] = ['wish4', 'standard5', 'wish5']

export const kqmDefaultExcludedWeapons = () =>
  (allWeaponKeys as readonly WeaponKey[]).filter((key) => {
    const group = kqmWeaponGroup(key)
    return (
      (getWeaponStat(key)?.rarity ?? 0) >= 4 &&
      !!group &&
      offByDefault.includes(group)
    )
  })

/**
 * What each group is compared at when every weapon is: a 4★ that may be a single copy or five at
 * both ends, a 5★ as one gets it
 */
const EVERY_WEAPON_AT = {
  bp: [1, 5],
  wish4: [1, 5],
  standard4: [1, 5],
  standard5: [1],
  wish5: [1],
} as const satisfies Record<KqmWeaponGroup, readonly number[]>

/**
 * Every weapon a member may wield, each at the refinements worth comparing (`EVERY_WEAPON_AT`; a
 * free one at the one set for it, else the only one it comes at, a 3★ at R5), whatever the
 * settings leave out
 */
export function kqmEveryWeapon(
  characterKey: CharacterKey,
  kqm: TeamOptKqm = defaultTeamOptKqm
): KqmWeapon[] {
  return kqmWeapons(characterKey, undefined, { all: true }).flatMap(
    ({ key, refinement }) => {
      // (Moonweaver's Dawn: a free copy, and a weapon banner's too)
      const group = key === 'MoonweaversDawn' ? 'wish4' : kqmWeaponGroup(key)
      const at =
        group && getWeaponStat(key).rarity > 3
          ? EVERY_WEAPON_AT[group]
          : [kqm.refinements?.[key] ?? refinement]
      return at.map((r) => ({ key, refinement: r }))
    }
  )
}

/**
 * A run's settings with every weapon allowed to one member (`kqmEveryWeapon`, and the one it
 * holds), the others' as they are: for `compareTeamKqm` to rank them all on the run's team
 */
export function kqmWithEveryWeapon(
  kqm: TeamOptKqm = defaultTeamOptKqm,
  characterKey: CharacterKey,
  held: KqmWeapon
): TeamOptKqm {
  const every = kqmEveryWeapon(characterKey, kqm)
  const isListed = every.some(
    ({ key, refinement }) => key === held.key && refinement === held.refinement
  )
  const { [characterKey]: _, ...signature } = kqm.signature ?? {}
  return {
    ...kqm,
    signature,
    lockedWeapons: {
      ...kqm.lockedWeapons,
      [characterKey]: isListed ? every : [...every, held],
    },
    // (they are all in the list already)
    compareRefinements: undefined,
  }
}
