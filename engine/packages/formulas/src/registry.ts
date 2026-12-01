import type {
  ArtifactSetKey,
  CharacterKey,
  CharacterSheetKey,
  GenderKey,
  TravelerKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allTravelerKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { type Data, mergeData } from '@genshin-optimizer/gi/wr'
import { artifactFormulas } from './artifacts'
import { characterFormulas } from './characters'
import { weaponFormulas } from './weapons'

export const allArtifactData = mergeData(
  Object.values(artifactFormulas).map((f) => f.data)
)

export const weaponDisplayData = Object.fromEntries(
  allWeaponTypeKeys.map((type) => [
    type,
    mergeData(
      Object.entries(weaponFormulas)
        .filter(([key]) => getWeaponStat(key as WeaponKey).weaponType === type)
        .map(([, f]) => ({ display: f.data.display }))
    ),
  ])
) as Record<WeaponTypeKey, Data>

export function charSheetKey(
  charKey: CharacterKey,
  gender: GenderKey
): CharacterSheetKey {
  return allTravelerKeys.includes(charKey as TravelerKey)
    ? (`${charKey}${gender}` as CharacterSheetKey)
    : (charKey as CharacterSheetKey)
}

export function characterData(
  charKey: CharacterKey,
  gender: GenderKey
): Data | undefined {
  return (
    characterFormulas as Partial<Record<CharacterSheetKey, { data: Data }>>
  )[charSheetKey(charKey, gender)]?.data
}

export function weaponData(key: WeaponKey): Data | undefined {
  return (weaponFormulas as Partial<Record<WeaponKey, { data: Data }>>)[key]
    ?.data
}

export function artifactData(key: ArtifactSetKey): Data | undefined {
  return (artifactFormulas as Partial<Record<ArtifactSetKey, { data: Data }>>)[
    key
  ]?.data
}
