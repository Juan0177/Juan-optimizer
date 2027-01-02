import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'
import { selectableCharacterKeys } from '../components/character/selectableCharacters'

/** A place in a team: whoever is in it, or nobody yet */
export type TeamSlot = CharacterKey | ''

/** `/teams?new=Mitya`: the Teams page with a new team being picked, and who is in it already */
export const NEW_TEAM_PARAM = 'new'

/** A new team's places, as its address has them: `Mitya`, or `,Bennett` with the first one free */
export function newTeamSlots(asked = ''): TeamSlot[] {
  const keys = asked.split(',')
  return [0, 1, 2, 3].map(
    (place) =>
      selectableCharacterKeys.find((key) => keys.indexOf(key) === place) ?? ''
  )
}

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
