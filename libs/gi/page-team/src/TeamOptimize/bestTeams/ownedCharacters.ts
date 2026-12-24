// juanlab: find the best teams, which characters the user has: all but those a saved row added
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  defaultCharacterAscension,
  defaultCharacterLevel,
  defaultTalentLevel,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultInitialWeaponKey } from '@genshin-optimizer/gi/db'
import { getCharWeaponType } from '@genshin-optimizer/gi/stats'
import type { AddedBySave } from './prefs'
import { readAddedBySave, writeAddedBySave } from './prefs'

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
 * Whether a character is still as the app adds it, with its starting weapon and no artifact, its
 * constellation aside: a saved team sets it, the mark has it. (Travelers wear the same gear: one just
 * added has another's)
 */
function untouched(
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

/** The marks a search's copy of the database was made with (`passAdded`) */
const passed = new WeakMap<ArtCharDatabase, AddedBySave>()
const addedIn = (database: ArtCharDatabase) =>
  passed.get(database) ?? readAddedBySave(database.dbIndex)

/** A search's copy goes by the marks there are now */
export const passAdded = (
  database: ArtCharDatabase,
  copy: ArtCharDatabase
): void => {
  forgetDeleted(database)
  passed.set(copy, addedIn(database))
}

/**
 * Whether the user has a character: it is in the database, and not only because a saved row added it
 * and nobody touched it since. (The mark holds its starting weapon: deleted and added again by hand,
 * it has another one)
 */
export function isOwned(
  database: ArtCharDatabase,
  characterKey: CharacterKey
): boolean {
  const char = database.chars.get(characterKey)
  const mark = addedIn(database)[characterKey]
  return (
    !!char &&
    !(
      mark?.weapon === char.equippedWeapon &&
      mark.constellation === char.constellation &&
      untouched(database, characterKey)
    )
  )
}

/** Remembers the characters a save has added */
export function markAdded(
  database: ArtCharDatabase,
  characterKeys: readonly CharacterKey[]
): void {
  if (!characterKeys.length) return
  forgetDeleted(database)
  writeAddedBySave(database.dbIndex, {
    ...readAddedBySave(database.dbIndex),
    ...Object.fromEntries(
      characterKeys.flatMap((k) => {
        const char = database.chars.get(k)
        return char
          ? [
              [
                k,
                {
                  weapon: char.equippedWeapon,
                  constellation: char.constellation,
                },
              ],
            ]
          : []
      })
    ),
  })
}

const followed = new WeakSet<ArtCharDatabase>()
/** A character deleted loses its mark (its weapon's id may be given again, once deleted too) */
function forgetDeleted(database: ArtCharDatabase) {
  if (followed.has(database)) return
  followed.add(database)
  database.chars.followAny((key, reason) => {
    if (reason !== 'remove') return
    const { [key]: mark, ...others } = readAddedBySave(database.dbIndex)
    if (mark) writeAddedBySave(database.dbIndex, others)
  })
}
