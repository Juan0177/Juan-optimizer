import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/** The teams a loadout is in */
export const teamsWithLoadout = (
  database: ArtCharDatabase,
  teamCharId: string
) =>
  database.teams.entries.filter(([, { loadoutData }]) =>
    loadoutData.some((datum) => datum?.teamCharId === teamCharId)
  )

/** Deletes a loadout; returns what brings it back, in the teams it was in */
export function removeLoadoutWithUndo(
  database: ArtCharDatabase,
  teamCharId: string
) {
  const teamChar = database.teamChars.get(teamCharId)
  if (!teamChar) return () => {}
  const optConfig = database.optConfigs.get(teamChar.optConfigId)
  const teams = teamsWithLoadout(database, teamCharId)
  const membersOf = (teamId: string) =>
    database.teams
      .get(teamId)
      ?.loadoutData.map((datum) => datum?.teamCharId)
      .join()
  database.teamChars.remove(teamCharId)
  const left = teams.map(([id]) => membersOf(id))
  return () => {
    if (database.teamChars.get(teamCharId)) return
    if (optConfig) database.optConfigs.set(teamChar.optConfigId, optConfig)
    database.teamChars.set(teamCharId, teamChar)
    // (a team whose members changed since then stays as it is now)
    for (const [i, [id, { loadoutData, teamOpt, lastEdit }]] of teams.entries())
      if (left[i] !== undefined && membersOf(id) === left[i])
        database.teams.set(id, { loadoutData, teamOpt, lastEdit })
  }
}

/** Deletes a character with its loadouts; returns what brings all of it back, wearing what it wore */
export function removeCharacterWithUndo(
  database: ArtCharDatabase,
  characterKey: CharacterKey
) {
  const character = database.chars.get(characterKey)
  if (!character) return () => {}
  const { equippedArtifacts, equippedWeapon, ...stored } = character
  const artifacts = Object.values(equippedArtifacts).flatMap(
    (id) => database.arts.get(id) ?? []
  )
  const weapon = database.weapons.get(equippedWeapon)
  const undoLoadouts = database.teamChars.entries
    .filter(([, { key }]) => key === characterKey)
    .map(([id]) => removeLoadoutWithUndo(database, id))
  database.chars.remove(characterKey)
  return () => {
    if (database.chars.get(characterKey)) return
    database.chars.set(characterKey, stored)
    // (one given to someone else since then stays there)
    for (const { id, location } of artifacts)
      if (database.arts.get(id)?.location === '')
        database.arts.set(id, { location })
    if (weapon && database.weapons.get(weapon.id)?.location === '')
      database.weapons.set(weapon.id, { location: weapon.location })
    for (const undo of undoLoadouts.reverse()) undo()
  }
}
