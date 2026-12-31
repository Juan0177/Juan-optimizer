import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { onFieldByHand } from '@genshin-optimizer/gi/db'
import { teamMemberKeys } from '@genshin-optimizer/gi/ui'
import { actingTimes, longest } from './actingTimes'

/** Every team in the player's own order; the ones made since come after it, as they were added */
export function savedTeamOrder(database: ArtCharDatabase): string[] {
  const placed = new Set(
    database.displayTeam
      .get()
      .teamOrder.filter((id) => database.teams.get(id) !== undefined)
  )
  return [...placed, ...database.teams.keys.filter((id) => !placed.has(id))]
}

/**
 * `id` in the place of `overId`, the teams between them moving up or down by one. `listed`: the
 * teams it moves among, in their order; the rest (filtered out, another group's) stay where they
 * are.
 */
export function moveTeam(
  order: readonly string[],
  listed: readonly string[],
  id: string,
  overId: string
): string[] {
  const from = listed.indexOf(id)
  const to = listed.indexOf(overId)
  if (from < 0 || to < 0 || from === to) return [...order]
  const moved = listed.filter((other) => other !== id)
  moved.splice(to, 0, id)
  const isListed = new Set(listed)
  let next = 0
  return order.map((other) => (isListed.has(other) ? moved[next++] : other))
}

/**
 * Who a team's on-field DPS is: the member who plays longest in its rotation (without one, who is
 * on the field for its attacks entered by hand, else its first member)
 */
export function onFielder(
  database: ArtCharDatabase,
  teamId: string,
  nameOf: (key: CharacterKey) => string = String
): CharacterKey | undefined {
  const team = database.teams.get(teamId)
  if (!team) return undefined
  const { teamOpt } = team
  const keys = teamMemberKeys(database, team.loadoutData)
  const members = teamOpt?.energyCalculator?.members
  const saved = Object.fromEntries(
    keys.map((key) => [key, members?.[key]?.fieldTime ?? 0])
  )
  // (field times set by hand are the player's word)
  const byHand = keys.some((key) =>
    members?.[key]?.edited?.includes('fieldTime')
  )
  const times =
    (members && !byHand && actingTimes(database, teamId, saved, nameOf)) ||
    saved
  return longest(keys, times, teamOpt && onFieldByHand(teamOpt, keys))
}

export interface TeamGroup {
  /** Its on-field DPS (undefined: teams without members) */
  key: CharacterKey | undefined
  ids: string[]
}

/** The teams by on-field DPS: groups and their teams both in the order the list has them */
export function groupTeams(
  database: ArtCharDatabase,
  teamIds: readonly string[],
  nameOf?: (key: CharacterKey) => string
): TeamGroup[] {
  const groups = new Map<CharacterKey | undefined, string[]>()
  for (const id of teamIds) {
    const key = onFielder(database, id, nameOf)
    const ids = groups.get(key)
    if (ids) ids.push(id)
    else groups.set(key, [id])
  }
  const list = [...groups].map(([key, ids]) => ({ key, ids }))
  return [
    ...list.filter((g) => g.key !== undefined),
    ...list.filter((g) => g.key === undefined),
  ]
}
