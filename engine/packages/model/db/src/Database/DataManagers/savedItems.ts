/*
 * Artifacts and weapons just as this version saves them, told at a glance. A database opens with
 * thousands: those are taken as they are, and only others go through their manager's `validate`,
 * which would give the very same (savedItems.test).
 */
import type {
  ArtifactRarity,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allLocationCharacterKeys,
  allSubstatKeys,
  allWeaponKeys,
  artMaxLevel,
  artSlotMainKeys,
  validateWeaponLevelAsc,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact, IWeapon } from '@genshin-optimizer/gi/good'
import { coreStats } from '@genshin-optimizer/gi/stats'
import { getSubstatRange } from '@genshin-optimizer/gi/util'

const setKeys: ReadonlySet<string> = new Set(allArtifactSetKeys)
const weaponKeys: ReadonlySet<string> = new Set(allWeaponKeys)
const substatKeys: ReadonlySet<string> = new Set(allSubstatKeys)
const locations: ReadonlySet<string> = new Set([
  ...allLocationCharacterKeys,
  '',
])

/** Whether an object's fields are among `fields`, in that order (as they are saved) */
function hasInOrder(saved: object, fields: readonly string[]) {
  let next = 0
  for (const key in saved) {
    next = fields.indexOf(key, next) + 1
    if (!next) return false
  }
  return true
}
const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isWhole = (value: unknown, from: number, to: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= from &&
  (value as number) <= to
const isFlag = (value: unknown) =>
  value === undefined || typeof value === 'boolean'

const artifactFields = [
  'setKey',
  'rarity',
  'level',
  'slotKey',
  'mainStatKey',
  'substats',
  'totalRolls',
  'astralMark',
  'elixirCrafted',
  'location',
  'lock',
  'unactivatedSubstats',
] as const

export function isSavedArtifact(saved: unknown): saved is IArtifact {
  if (!isObject(saved) || !hasInOrder(saved, artifactFields)) return false
  const artifact = saved as IArtifact
  const { rarity, slotKey, mainStatKey, substats, unactivatedSubstats } =
    artifact
  if (!setKeys.has(artifact.setKey)) return false
  const set = coreStats.art.data[artifact.setKey]
  return (
    !!set?.slots.includes(slotKey) &&
    set.rarities.includes(rarity) &&
    isWhole(artifact.level, 0, artMaxLevel[rarity]) &&
    artSlotMainKeys[slotKey].includes(mainStatKey) &&
    (artifact.totalRolls === undefined || isWhole(artifact.totalRolls, 0, 9)) &&
    isFlag(artifact.astralMark) &&
    isFlag(artifact.elixirCrafted) &&
    locations.has(artifact.location) &&
    typeof artifact.lock === 'boolean' &&
    areSavedSubstats(substats, rarity, mainStatKey) &&
    (unactivatedSubstats === undefined ||
      ((artifact.level < 4 || !!substats[3].key) &&
        areSavedSubstats(unactivatedSubstats, rarity, mainStatKey)))
  )
}

const substatFields = ['key', 'value', 'initialValue'] as const

function areSavedSubstats(
  substats: unknown,
  rarity: ArtifactRarity,
  mainStatKey: MainStatKey
) {
  if (!Array.isArray(substats) || substats.length !== 4) return false
  for (const substat of substats) {
    if (!isObject(substat) || !hasInOrder(substat, substatFields)) return false
    const { key, value, initialValue } = substat as IArtifact['substats'][0]
    if (key === '') {
      if (value !== 0 || initialValue !== undefined) return false
      continue
    }
    if (!substatKeys.has(key) || (key as string) === mainStatKey) return false
    if (initialValue !== undefined && !Number.isFinite(initialValue))
      return false
    const [low, high] = substatRange(rarity, key)
    if (
      !(value >= low && value <= high) ||
      value !==
        (key.endsWith('_') ? Math.round(value * 10) / 10 : Math.round(value))
    )
      return false
  }
  return true
}

const ranges = new Map<string, readonly [number, number]>()
function substatRange(rarity: ArtifactRarity, key: SubstatKey) {
  const id = `${rarity}${key}`
  let range = ranges.get(id)
  if (!range) {
    const { low, high } = getSubstatRange(rarity, key)
    ranges.set(id, (range = [low, high]))
  }
  return range
}

const weaponFields = [
  'key',
  'level',
  'ascension',
  'refinement',
  'location',
  'lock',
] as const

export function isSavedWeapon(saved: unknown): saved is IWeapon {
  if (!isObject(saved) || !hasInOrder(saved, weaponFields)) return false
  const { key, level, ascension, refinement, location, lock } = saved as IWeapon
  if (!weaponKeys.has(key) || !locations.has(location)) return false
  const weapon = coreStats.weapon.data[key]
  if (!weapon || !isWhole(level, 1, 90) || !isWhole(ascension, 0, 6))
    return false
  const valid = validateWeaponLevelAsc(level, ascension, weapon.rarity)
  const wearer = location ? coreStats.char.data[location] : undefined
  return (
    valid.level === level &&
    valid.ascension === ascension &&
    isWhole(refinement, 1, 5) &&
    typeof lock === 'boolean' &&
    (!wearer || wearer.weaponType === weapon.weaponType)
  )
}
