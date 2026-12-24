// juanlab: find the best teams, characters the app added by itself, as any team does with its members
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  defaultCharacterAscension,
  defaultCharacterLevel,
  defaultTalentLevel,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultInitialWeaponKey } from '@genshin-optimizer/gi/db'
import { getCharWeaponType } from '@genshin-optimizer/gi/stats'

/** At the level, ascension and talents the app adds one with (`initialCharacter`): 90, 6 and 9/9/9 */
function asAdded(database: ArtCharDatabase, characterKey: CharacterKey) {
  const char = database.chars.get(characterKey)
  return (
    !!char &&
    char.level === defaultCharacterLevel &&
    char.ascension === defaultCharacterAscension &&
    Object.values(char.talent).every((level) => level === defaultTalentLevel)
  )
}

/**
 * Whether a character is in the database only as the app adds it, with its starting weapon and no
 * artifact: it says nothing of what the user has. Its constellation does not count: a saved team
 * sets it. (Travelers wear the same gear: one just added is a real build when another has one)
 */
export function justAdded(
  database: ArtCharDatabase,
  characterKey: CharacterKey
): boolean {
  if (!asAdded(database, characterKey)) return false
  const { equippedWeapon, equippedArtifacts } =
    database.chars.get(characterKey)!
  const weapon = database.weapons.get(equippedWeapon)
  return (
    !Object.values(equippedArtifacts).some((id) => id) &&
    (!weapon ||
      weapon.key === defaultInitialWeaponKey(getCharWeaponType(characterKey)))
  )
}
