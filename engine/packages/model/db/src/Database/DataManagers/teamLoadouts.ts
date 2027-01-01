import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import type {
  ArtifactData,
  BuildTypeKey,
  LoadoutDatum,
  PreviousBuild,
} from './Team'
import { buildTypeKeys } from './Team'

/** What a slot remembers as its build before a theorycraft one: kept while it stays on theorycraft */
function previousOf(datum: LoadoutDatum | undefined): unknown {
  if (!datum) return undefined
  if (datum.buildType === 'tc') return datum.previousBuild
  return {
    buildType: datum.buildType,
    buildId: datum.buildType === 'real' ? datum.buildId : '',
  }
}

/**
 * The build a slot on a theorycraft build goes back to: the one it gives, else the one the slot
 * was on before (`before`, the team as it was); a saved build gone since, or another character's,
 * is the equipped build
 */
export function slotPreviousBuild(
  database: ArtCharDatabase,
  datum: Partial<LoadoutDatum>,
  before: readonly (LoadoutDatum | undefined)[] | undefined,
  characterKey: CharacterKey
): PreviousBuild | undefined {
  const previous =
    datum.previousBuild ??
    previousOf(before?.find((d) => d?.teamCharId === datum.teamCharId))
  if (!previous || typeof previous !== 'object') return undefined
  const { buildType, buildId } = previous as Partial<PreviousBuild>
  if (buildType !== 'real' && buildType !== 'equipped') return undefined
  return buildType === 'real' &&
    typeof buildId === 'string' &&
    database.builds.get(buildId)?.characterKey === characterKey
    ? { buildType: 'real', buildId }
    : { buildType: 'equipped', buildId: '' }
}

/** What a slot compares its build with: one of the character's builds, else the equipped one */
export function slotCompare(
  database: ArtCharDatabase,
  datum: Partial<LoadoutDatum>,
  characterKey: CharacterKey
): Pick<
  LoadoutDatum,
  'compare' | 'compareType' | 'compareBuildId' | 'compareBuildTcId'
> {
  const build = database.builds.get(datum.compareBuildId)
  const buildTc = database.buildTcs.get(datum.compareBuildTcId)
  const compareBuildId =
    build?.characterKey === characterKey && build.weaponId
      ? datum.compareBuildId!
      : ''
  const compareBuildTcId =
    buildTc?.characterKey === characterKey ? datum.compareBuildTcId! : ''
  const type = datum.compareType
  const gone =
    !type ||
    !buildTypeKeys.includes(type) ||
    (type === 'real' && !compareBuildId) ||
    (type === 'tc' && !compareBuildTcId)
  return {
    compare: datum.compare === true,
    compareType: gone ? 'equipped' : type,
    compareBuildId,
    compareBuildTcId,
  }
}

/** A team's members on copies of their loadouts (one loadout in two slots: one copy) */
export function isolatedLoadoutData(
  database: ArtCharDatabase,
  loadoutData: readonly (LoadoutDatum | undefined)[]
) {
  const copies = new Map<string, string>()
  return loadoutData.map((datum) => {
    if (!datum) return datum
    let copyId = copies.get(datum.teamCharId)
    if (!copyId) {
      copyId = database.teamChars.copy(datum.teamCharId)
      if (!copyId) return datum
      copies.set(datum.teamCharId, copyId)
    }
    return { ...datum, teamCharId: copyId }
  })
}

/** The loadouts of one file, by what they hold: its id, and its builds' by what each holds */
export type ImportedLoadouts = Map<
  string,
  { teamCharId: string; builds: Map<string, string> }
>

/** An exported loadout as `importLoadout` adds it, or the same one added before with its builds */
function importedLoadout(
  database: ArtCharDatabase,
  entry: object,
  family: ImportedLoadouts
) {
  const {
    buildTcs,
    activeBuildTc: _active,
    ...rest
  } = entry as {
    key: CharacterKey
    buildTcs?: unknown
    activeBuildTc?: unknown
  }
  const builds = Array.isArray(buildTcs) ? buildTcs : []
  const id = JSON.stringify(rest)
  const known = family.get(id)
  if (!known) {
    const added = database.teamChars.importLoadout(entry)
    if (added)
      family.set(id, {
        teamCharId: added.teamCharId,
        builds: new Map(
          builds.map((build, i) => [JSON.stringify(build), added.buildTcIds[i]])
        ),
      })
    return added
  }
  const { teamCharId } = known
  return {
    teamCharId,
    buildTcIds: builds.map((build) => {
      const holds = JSON.stringify(build)
      const buildTcId =
        known.builds.get(holds) ??
        database.teamChars.importBuildTc(build, rest.key, teamCharId)
      known.builds.set(holds, buildTcId)
      return buildTcId
    }),
  }
}

/** Whether they are an exported team's members: up to four, each once, with what can be read */
export function areExportedLoadouts(
  database: ArtCharDatabase,
  entries: unknown
): entries is unknown[] {
  if (!Array.isArray(entries) || entries.length > 4) return false
  const roster = new Set<CharacterKey>()
  return entries.every((entry) => {
    if (entry == null) return true
    if (typeof entry !== 'object' || Array.isArray(entry)) return false
    const { key, customMultiTargets, buildTcs, optConfig } = entry
    if (
      !allCharacterKeys.includes(key) ||
      roster.has(key) ||
      (customMultiTargets != null && !Array.isArray(customMultiTargets)) ||
      (buildTcs != null &&
        (!Array.isArray(buildTcs) ||
          buildTcs.some(
            (build) =>
              !build ||
              typeof build !== 'object' ||
              Array.isArray(build) ||
              !database.buildTcs.validate({ ...build, characterKey: key })
          ))) ||
      (optConfig != null &&
        (typeof optConfig !== 'object' || Array.isArray(optConfig)))
    )
      return false
    roster.add(key)
    return true
  })
}

/**
 * An exported team's members, imported: each on the build it was on when exported (marked by the
 * export), as a theorycraft build; `onImported` when one is. A loadout already in `family` (a
 * version shares its original's) is not added twice.
 */
export function importedLoadoutData(
  database: ArtCharDatabase,
  entries: readonly unknown[],
  family: ImportedLoadouts = new Map()
) {
  const loadoutData = entries.map((entry) => {
    if (entry == null) return undefined
    const loadout = importedLoadout(database, entry, family)
    if (!loadout) return undefined
    const active = (entry as { activeBuildTc?: unknown }).activeBuildTc
    const buildTcId =
      typeof active === 'number' && Number.isInteger(active)
        ? loadout.buildTcIds[active]
        : undefined
    return {
      teamCharId: loadout.teamCharId,
      ...(buildTcId && { buildType: 'tc', buildTcId }),
    } as LoadoutDatum
  })
  return {
    loadoutData,
    onImported: loadoutData.some((datum) => datum?.buildType === 'tc'),
  }
}

/**
 * A member on a theorycraft build back on the build it used before (its saved build, else the
 * equipped one); a member not on theorycraft is left as it is
 */
export function restorePreviousBuild(
  database: ArtCharDatabase,
  teamId: string,
  teamCharId: string
) {
  const datum = database.teams.getLoadoutDatum(teamId, teamCharId)
  if (datum?.buildType !== 'tc') return
  const previous = datum.previousBuild
  database.teams.setLoadoutDatum(teamId, teamCharId, {
    buildType: previous?.buildType ?? 'equipped',
    ...(previous?.buildType === 'real' && { buildId: previous.buildId }),
  })
}

/** A team with members always has one at its first place: the next one comes there */
export function fillFirstPlace(loadoutData: (LoadoutDatum | undefined)[]) {
  const index = loadoutData.findIndex((datum) => datum)
  if (index <= 0) return
  loadoutData[0] = loadoutData[index]
  loadoutData[index] = undefined
}

/** A member's artifacts in brief: how many of each set, and the main stats that vary */
export function loadoutArtifactData(
  database: ArtCharDatabase,
  loadoutDatum: LoadoutDatum
): ArtifactData {
  if (loadoutDatum.buildType === 'tc') {
    const buildTc = database.buildTcs.get(loadoutDatum.buildTcId)
    if (!buildTc) return { setNum: {}, mains: {} }
    const { sets, slots } = buildTc.artifact
    return {
      setNum: sets,
      mains: {
        sands: slots.sands.statKey,
        goblet: slots.goblet.statKey,
        circlet: slots.circlet.statKey,
      },
    }
  }
  const artifacts = database.teams.getLoadoutArtifacts(loadoutDatum)
  const setNum: NonNullable<ArtifactData['setNum']> = {}
  for (const art of Object.values(artifacts))
    if (art) setNum[art.setKey] = (setNum[art.setKey] ?? 0) + 1
  return {
    setNum,
    mains: {
      sands: artifacts.sands?.mainStatKey,
      goblet: artifacts.goblet?.mainStatKey,
      circlet: artifacts.circlet?.mainStatKey,
    },
  }
}

/** Calls back when a member's saved or theorycraft build, or a piece of its gear, changes */
export function followBuild(
  database: ArtCharDatabase,
  buildType: BuildTypeKey,
  buildId: string,
  buildTcId: string,
  callback: () => void
): () => void {
  if (buildType === 'tc') return database.buildTcs.follow(buildTcId, callback)
  const build = buildType === 'real' ? database.builds.get(buildId) : undefined
  if (!build) return () => {}
  const unfollows = [
    database.builds.follow(buildId, callback),
    ...(build.weaponId
      ? [database.weapons.follow(build.weaponId, callback)]
      : []),
    ...Object.values(build.artifactIds).flatMap((id) =>
      id ? [database.arts.follow(id, callback)] : []
    ),
  ]
  return () => unfollows.forEach((unfollow) => unfollow())
}
