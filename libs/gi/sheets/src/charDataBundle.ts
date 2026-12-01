import { charData } from '@genshin-optimizer/engine/formulas'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import type { CharInfo, Data } from '@genshin-optimizer/gi/wr'
import { getCharSheet } from './Characters'
import type { CharacterSheet } from './Characters/CharacterSheet'
import { getWeaponSheet } from './Weapons'
import type { WeaponSheet } from './Weapons/WeaponSheet'

export type CharBundle = {
  character: ICachedCharacter
  weapon: ICachedWeapon
  characterSheet: CharacterSheet
  weaponSheet: WeaponSheet
  data: Data[]
}

export function getCharDataBundle(
  database: ArtCharDatabase,
  useCustom = false,
  mainStatAssumptionLevel: number,
  charInfo: CharInfo,
  weapon: ICachedWeapon,
  artifacts: ICachedArtifact[] | Data
): CharBundle | undefined {
  const characterSheet = getCharSheet(charInfo.key, database.gender)
  const weaponSheet = getWeaponSheet(weapon.key)
  const data = charData(
    database.gender,
    useCustom,
    mainStatAssumptionLevel,
    charInfo,
    weapon,
    artifacts
  )
  if (!characterSheet || !weaponSheet || !data) return undefined
  const character = database.chars.get(charInfo.key)!
  return { character, weapon, characterSheet, weaponSheet, data }
}
