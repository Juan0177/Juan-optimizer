import type {
  ArtCharDatabase,
  LoadoutDatum,
  PreviousBuild,
} from '@genshin-optimizer/gi/db'

/** Where a theorycraft build's way back pointed before the team kept it (read only, for old slots) */
const legacyKey = (teamCharId: string) => `go_tcFrom_${teamCharId}`

/**
 * The build to go back to from a theorycraft build: the one the member used before it (Equipped
 * when that saved build is gone)
 */
export function buildBeforeTc(
  database: ArtCharDatabase,
  loadoutDatum: LoadoutDatum
): PreviousBuild {
  if (loadoutDatum.previousBuild) return loadoutDatum.previousBuild
  const hasReal =
    !!loadoutDatum.buildId && !!database.builds.get(loadoutDatum.buildId)
  let stored: string | null = null
  try {
    stored = localStorage.getItem(legacyKey(loadoutDatum.teamCharId))
  } catch {
    stored = null
  }
  return hasReal && stored !== 'equipped'
    ? { buildType: 'real', buildId: loadoutDatum.buildId }
    : { buildType: 'equipped', buildId: '' }
}

/** The loadout fields that put a member back on `previous` */
export const previousBuildDatum = (previous: PreviousBuild) =>
  previous.buildType === 'real'
    ? { buildType: 'real' as const, buildId: previous.buildId }
    : { buildType: 'equipped' as const }
