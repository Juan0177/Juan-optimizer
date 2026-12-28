import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/**
 * Deletes artifacts and weapons (a locked piece, and a weapon in use, stays), and returns how many
 * went and what brings them back as they were: worn by who wore them, in the builds they were in
 */
export function removeGearWithUndo(
  database: ArtCharDatabase,
  {
    artifactIds = [],
    weaponIds = [],
  }: { artifactIds?: readonly string[]; weaponIds?: readonly string[] }
) {
  const arts = artifactIds
    .flatMap((id) => database.arts.get(id) ?? [])
    .filter(({ lock }) => !lock)
  const weapons = weaponIds
    .flatMap((id) => database.weapons.get(id) ?? [])
    .filter(({ lock, location }) => !lock && !location)
  const going = new Set(weapons.map(({ id }) => id))
  const builds = database.builds.entries.filter(
    ([, { weaponId }]) => weaponId && going.has(weaponId)
  )
  const before = new Set(database.weapons.keys)
  for (const { id } of arts) database.arts.remove(id)
  for (const { id } of weapons) database.weapons.remove(id)
  // (a build without its weapon takes a plain one: a new one if there is none to spare)
  const standIns = database.weapons.values.filter(({ id }) => !before.has(id))

  const undo = () => {
    for (const art of arts) database.arts.set(art.id, art)
    for (const weapon of weapons) database.weapons.set(weapon.id, weapon)
    for (const [id, { weaponId }] of builds)
      if (database.builds.get(id)) database.builds.set(id, { weaponId })
    // (one that was changed since then stays)
    for (const standIn of standIns)
      if (
        database.weapons.get(standIn.id) === standIn &&
        !database.builds.values.some(({ weaponId }) => weaponId === standIn.id)
      )
        database.weapons.remove(standIn.id)
  }
  return { count: arts.length + weapons.length, undo }
}
