// juanlab: three teams for Stygian Onslaught, which characters may be on field
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { sameCharacter } from '../poolChoice'
import type { RotationLibrary } from '../rotationLibrary'

export const MIN_MAINS = 3
export const MAX_MAINS = 6

/**
 * Those chosen until the player does: of the characters with a real build, the ones whose best team
 * in the library has the most DPS (none there: not chosen), with one Traveler
 */
export function defaultMains(
  built: readonly CharacterKey[],
  library: RotationLibrary
): CharacterKey[] {
  const bestDps = (key: CharacterKey) =>
    Object.values(library[key] ?? {})
      .flat()
      .reduce((best, { dps }) => Math.max(best, dps), 0)
  return built
    .map((key) => ({ key, dps: bestDps(key) }))
    .filter(({ dps }) => dps > 0)
    .sort((a, b) => b.dps - a.dps)
    .map(({ key }) => key)
    .filter((key, i, all) => all.findIndex((k) => sameCharacter(k, key)) === i)
    .slice(0, MAX_MAINS)
}

/** Three to six, each once (the Traveler is one, whatever the element) */
export const canSearchMains = (mains: readonly CharacterKey[]): boolean =>
  mains.length >= MIN_MAINS &&
  mains.length <= MAX_MAINS &&
  new Set(mains.map(charKeyToLocCharKey)).size === mains.length

/** With one more, while there is room; another element of the Traveler takes the place of the one there */
export function addMain(
  mains: readonly CharacterKey[],
  key: CharacterKey
): CharacterKey[] {
  const same = mains.findIndex((k) => sameCharacter(k, key))
  if (same >= 0) return mains.map((k, i) => (i === same ? key : k))
  return mains.length < MAX_MAINS ? [...mains, key] : [...mains]
}
