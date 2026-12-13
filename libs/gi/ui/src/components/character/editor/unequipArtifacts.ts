import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/**
 * Moves every artifact the character wears to the inventory (its weapon stays: a character always
 * holds one). `undo` puts back each piece still in the inventory, into a slot still empty.
 */
export function unequipArtifacts(
  database: ArtCharDatabase,
  characterKey: CharacterKey
) {
  const location = charKeyToLocCharKey(characterKey)
  const worn = Object.values(
    database.chars.get(characterKey)?.equippedArtifacts ?? {}
  ).filter((id) => !!id && !!database.arts.get(id))
  for (const id of worn) database.arts.set(id, { location: '' })
  return {
    count: worn.length,
    undo: () => {
      const now = database.chars.get(characterKey)?.equippedArtifacts
      for (const id of worn) {
        const art = database.arts.get(id)
        if (art && !art.location && !now?.[art.slotKey])
          database.arts.set(id, { location })
      }
    },
  }
}
