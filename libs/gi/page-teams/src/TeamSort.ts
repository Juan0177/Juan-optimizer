import {
  type FilterConfigs,
  notEmpty,
  type SortConfigs,
  sortFunction,
} from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamSortKey } from '@genshin-optimizer/gi/db'
import { teamDps, teamMemberKeys } from '@genshin-optimizer/gi/ui'
import { savedTeamOrder } from './TeamOrder'

type SortValueKey = Exclude<TeamSortKey, 'custom'> | 'hasTeamOptDps'

const teamSortMap: Record<Exclude<TeamSortKey, 'custom'>, SortValueKey[]> = {
  name: ['name', 'lastEdit'],
  lastEdit: ['lastEdit'],
  teamOptDps: ['hasTeamOptDps', 'teamOptDps', 'name'],
}
/** Kept in the same order whether the list goes up or down: teams without a DPS stay last */
const fixedOrder: Partial<Record<TeamSortKey, SortValueKey[]>> = {
  teamOptDps: ['hasTeamOptDps', 'name'],
}

/** The teams in the order chosen on the page (a new list; the player's own has no direction) */
export function sortTeamIds(
  database: ArtCharDatabase,
  teamIds: readonly string[],
  sortType: TeamSortKey,
  ascending: boolean
): string[] {
  if (sortType === 'custom') {
    const listed = new Set(teamIds)
    return savedTeamOrder(database).filter((id) => listed.has(id))
  }
  const dps = new Map<string, number>()
  if (sortType === 'teamOptDps')
    for (const id of teamIds) {
      const members = teamMemberKeys(
        database,
        database.teams.get(id)?.loadoutData ?? []
      )
      const { teamOpt } = teamDps(database, id, members)
      if (teamOpt !== undefined) dps.set(id, teamOpt)
    }
  const configs: SortConfigs<SortValueKey, string> = {
    name: (id) => database.teams.get(id)?.name ?? '',
    lastEdit: (id) => database.teams.get(id)?.lastEdit ?? 0,
    teamOptDps: (id) => dps.get(id) ?? 0,
    hasTeamOptDps: (id) => (dps.has(id) ? 1 : 0),
  }
  return [...teamIds].sort(
    sortFunction(
      teamSortMap[sortType],
      ascending,
      configs,
      fixedOrder[sortType]
    )
  )
}

export const teamFilterKeys = ['charKeys', 'name'] as const
export type TeamFilterKey = (typeof teamFilterKeys)[number]

export type TeamFilterConfigs = FilterConfigs<TeamFilterKey, string>

export function teamFilterConfigs(
  database: ArtCharDatabase
): TeamFilterConfigs {
  return {
    charKeys: (teamId: string, filter: CharacterKey[]) => {
      if (!filter.length) return true

      const nonEmptyLoadoutData = database.teams
        .get(teamId)
        ?.loadoutData.filter(notEmpty)
      const characters = nonEmptyLoadoutData
        ?.map(({ teamCharId }) => database.teamChars.get(teamCharId)?.key)
        .filter(notEmpty)
      const allFilteredCharInTeam = filter.every((charKey) =>
        characters?.includes(charKey)
      )

      return allFilteredCharInTeam
    },
    name: (teamId: string, filter: string) =>
      !filter ||
      !!database.teams
        .get(teamId)
        ?.name.toLowerCase()
        .includes(filter.toLowerCase()),
  }
}
