import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'

/** A rotation played for a team that has none of its own */
export type AssumedRotation = Pick<TeamOpt, 'attacks' | 'rotationBuffs'>

interface Assumed {
  rotations: Map<string, AssumedRotation>
  listeners: Set<(teamId: string) => void>
}
const assumed = new WeakMap<ArtCharDatabase, Assumed>()
const assumedIn = (database: ArtCharDatabase) => {
  let kept = assumed.get(database)
  if (!kept)
    assumed.set(
      database,
      (kept = { rotations: new Map(), listeners: new Set() })
    )
  return kept
}
/** The teams last opened (each holds every hit of its rotation) */
const KEPT = 8

/**
 * Has the pages of a team without attacks count its buffs as `rotation` has them (undefined:
 * nothing is assumed). For this session: the team itself does not change.
 */
export function assumeRotation(
  database: ArtCharDatabase,
  teamId: string,
  rotation: AssumedRotation | undefined
) {
  const { rotations, listeners } = assumedIn(database)
  rotations.delete(teamId)
  if (rotation) rotations.set(teamId, rotation)
  if (rotations.size > KEPT) rotations.delete(rotations.keys().next().value!)
  for (const listener of [...listeners]) listener(teamId)
}

/** Calls back when another rotation is assumed for `teamId`, until the returned function is called */
export function followAssumedRotation(
  database: ArtCharDatabase,
  teamId: string,
  callback: () => void
) {
  const { listeners } = assumedIn(database)
  const listener = (changed: string) => {
    if (changed === teamId) callback()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether a team has attacks on Team optimize: a rotation played there, or entered by hand */
export const hasTeamAttacks = (teamOpt: Pick<TeamOpt, 'attacks'> | undefined) =>
  Object.values(teamOpt?.attacks ?? {}).some((list) => !!list?.length)

/** The rotation a team's pages count its buffs from: its own, else the one assumed for it */
export function pagesRotation(
  database: ArtCharDatabase,
  teamId: string
): (AssumedRotation & Partial<TeamOpt>) | undefined {
  const teamOpt = database.teams.get(teamId)?.teamOpt
  return hasTeamAttacks(teamOpt)
    ? teamOpt
    : (assumed.get(database)?.rotations.get(teamId) ?? teamOpt)
}
