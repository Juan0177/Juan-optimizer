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
    .map((id) => database.arts.get(id))
    .filter((art) => !!art && !art.lock)
  const weapons = weaponIds
    .map((id) => database.weapons.get(id))
    .filter((weapon) => !!weapon && !weapon.lock && !weapon.location)
  const going = new Set(weapons.map((weapon) => weapon!.id))
  const builds = database.builds.entries.filter(
    ([, { weaponId }]) => weaponId && going.has(weaponId)
  )
  const before = new Set(database.weapons.keys)
  for (const art of arts) database.arts.remove(art!.id)
  for (const weapon of weapons) database.weapons.remove(weapon!.id)
  // (a build without its weapon takes a plain one: a new one if there is none to spare, which may
  // get the id of one that went)
  const standIns = new Map(
    database.weapons.entries.filter(([id]) => !before.has(id) || going.has(id))
  )

  const undo = () => {
    // (one whose id a newer piece has by now comes back with another)
    for (const art of arts) {
      const { id, ...value } = art!
      if (database.arts.get(id)) database.arts.new(value)
      else database.arts.set(id, value)
    }
    const idNow = new Map<string, string>()
    for (const weapon of weapons) {
      const { id, ...value } = weapon!
      const there = database.weapons.get(id)
      if (!there || there === standIns.get(id)) database.weapons.set(id, value)
      else idNow.set(id, database.weapons.new(value))
    }
    for (const [buildId, { weaponId }] of builds)
      if (weaponId && database.builds.get(buildId))
        database.builds.set(buildId, {
          weaponId: idNow.get(weaponId) ?? weaponId,
        })
    for (const id of standIns.keys())
      if (
        !going.has(id) &&
        !database.builds.values.some(({ weaponId }) => weaponId === id)
      )
        database.weapons.remove(id)
  }
  return { count: arts.length + weapons.length, undo }
}
