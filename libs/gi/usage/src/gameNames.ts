import {
  allArtifactSetKeys,
  allCharacterKeys,
  allLocationCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'

/** What no error may name, with what is said instead: it would tell whom the visitor plays, and with what */
export const GAME_NAMES: ReadonlyMap<string, string> = new Map(
  Object.entries({
    '(character)': [...allCharacterKeys, ...allLocationCharacterKeys],
    '(weapon)': allWeaponKeys,
    '(set)': allArtifactSetKeys,
  }).flatMap(([instead, keys]) => keys.map((key) => [key, instead] as const))
)
