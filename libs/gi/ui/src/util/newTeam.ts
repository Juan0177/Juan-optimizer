import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'

/** A character's place in a team: on a loadout it has already, else on a new one */
export function teamPlaceOf(
  database: ArtCharDatabase,
  characterKey: CharacterKey
): LoadoutDatum | undefined {
  database.chars.getWithInitWeapon(characterKey)
  const teamCharId =
    database.teamChars.keys.find(
      (id) => database.teamChars.get(id)!.key === characterKey
    ) ?? database.teamChars.new(characterKey)
  return teamCharId ? ({ teamCharId } as LoadoutDatum) : undefined
}

/** Makes a team of these characters, in this order; returns its id */
export const newTeamOf = (
  database: ArtCharDatabase,
  characterKeys: readonly CharacterKey[]
): string =>
  database.teams.new({
    loadoutData: characterKeys.map((key) => teamPlaceOf(database, key)),
  })
