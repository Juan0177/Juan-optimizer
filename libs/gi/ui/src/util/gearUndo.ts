import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

function moved<T extends { id: string; location: string }>(
  before: readonly T[],
  get: (id: string) => T | undefined
) {
  return before.filter(({ id, location }) => {
    const now = get(id)
    return !!now && now.location !== location
  })
}

/**
 * Makes a change to gear (pieces put on a character, or on the saved build `buildId`), and
 * returns what puts it all back: the pieces it took from others too
 */
export function undoableGearChange(
  database: ArtCharDatabase,
  buildId: string | undefined,
  change: () => void
) {
  const build = buildId ? database.builds.get(buildId) : undefined
  const arts = database.arts.values
  const weapons = database.weapons.values
  change()
  const movedArts = moved(arts, (id) => database.arts.get(id))
  const movedWeapons = moved(weapons, (id) => database.weapons.get(id))
  return () => {
    if (build && buildId) {
      const { artifactIds, weaponId } = build
      database.builds.set(buildId, { artifactIds, weaponId })
    }
    // (the worn ones first: each swaps back with the piece in its place)
    for (const { id, location } of movedArts)
      if (location) database.arts.set(id, { location })
    for (const { id, location } of movedArts)
      if (!location) database.arts.set(id, { location })
    for (const { id, location } of movedWeapons)
      if (location) database.weapons.set(id, { location })
  }
}
