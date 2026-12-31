import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'

/**
 * Whether the player has the character, for an imported team: they had it before the import (it
 * did not add it), or have equipped artifacts on it since
 */
function hasOwnCharacter(
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  added: readonly CharacterKey[]
): boolean {
  const char = database.chars.get(characterKey)
  return (
    !!char &&
    (!added.includes(characterKey) ||
      Object.values(char.equippedArtifacts).some(Boolean))
  )
}

/**
 * An imported team's members that came with a build: still on it (as a theorycraft build), those
 * the player has (`switchable`, to their own gear) or not (`missing`, kept on it), and those moved
 * to their own gear (`onOwn`, which can go back). Empty for a team that was not imported.
 */
export function teamLinkOwnGear(
  database: ArtCharDatabase,
  teamId: string
): {
  switchable: CharacterKey[]
  missing: CharacterKey[]
  onOwn: CharacterKey[]
} {
  const team = database.teams.get(teamId)
  const out = {
    switchable: [] as CharacterKey[],
    missing: [] as CharacterKey[],
    onOwn: [] as CharacterKey[],
  }
  if (!team?.importedFrom) return out
  for (const datum of team.loadoutData) {
    if (!datum || !importedBuildOf(database, datum)) continue
    const characterKey = database.teamChars.get(datum.teamCharId)?.key
    if (!characterKey) continue
    // (on its own equipped or saved build, it can go back to the imported one)
    if (datum.buildType !== 'tc') out.onOwn.push(characterKey)
    else if (
      hasOwnCharacter(database, characterKey, team.importedFrom.added ?? [])
    )
      out.switchable.push(characterKey)
    else out.missing.push(characterKey)
  }
  return out
}

/**
 * The build an imported team's member came with: the imported build it was last on (an export can
 * bring several), else the first imported for its loadout, else the theorycraft build it is set to
 */
export function importedBuildOf(
  database: ArtCharDatabase,
  datum: Pick<LoadoutDatum, 'teamCharId' | 'buildTcId'>
): string | undefined {
  const last = datum.buildTcId
    ? database.buildTcs.get(datum.buildTcId)
    : undefined
  const imported = (build: { origin?: string; srcTeamCharId?: string }) =>
    build.origin === 'import' && build.srcTeamCharId === datum.teamCharId
  if (last && imported(last)) return datum.buildTcId
  const marked = database.buildTcs.entries.find(([, build]) =>
    imported(build)
  )?.[0]
  return marked ?? (last ? datum.buildTcId : undefined)
}

/**
 * Moves an imported team's members the player has onto their own characters, weapons and
 * artifacts (equipped), so Optimize team searches their pieces. The imported builds stay in each
 * member's theorycraft builds, to switch back to. Returns who was moved.
 */
export function teamLinkUseOwnGear(
  database: ArtCharDatabase,
  teamId: string
): CharacterKey[] {
  const { switchable } = teamLinkOwnGear(database, teamId)
  if (!switchable.length) return []
  database.teams.set(teamId, (team) => {
    team.loadoutData = team.loadoutData.map((datum) => {
      const key = datum && database.teamChars.get(datum.teamCharId)?.key
      if (!datum || !key || !switchable.includes(key)) return datum
      // (back to the build it used before the imported one, when it had one here)
      const previous = datum.previousBuild
      return {
        ...datum,
        buildType: previous?.buildType ?? 'equipped',
        ...(previous?.buildType === 'real' && { buildId: previous.buildId }),
      }
    })
  })
  return switchable
}

/** Moves an imported team's members on their own gear back to the imported builds; who moved */
export function teamLinkUseImported(
  database: ArtCharDatabase,
  teamId: string
): CharacterKey[] {
  const { onOwn } = teamLinkOwnGear(database, teamId)
  if (!onOwn.length) return []
  database.teams.set(teamId, (team) => {
    team.loadoutData = team.loadoutData.map((datum) => {
      const key = datum && database.teamChars.get(datum.teamCharId)?.key
      const buildTcId =
        datum && key && onOwn.includes(key)
          ? importedBuildOf(database, datum)
          : undefined
      return datum && buildTcId
        ? { ...datum, buildType: 'tc', buildTcId }
        : datum
    })
  })
  return onOwn
}
