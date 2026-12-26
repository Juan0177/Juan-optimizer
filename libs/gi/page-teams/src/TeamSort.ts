import {
  type FilterConfigs,
  notEmpty,
  type SortConfigs,
  sortFunction,
} from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamSortKey } from '@genshin-optimizer/gi/db'
import { teamCost, teamDps, teamMemberKeys } from '@genshin-optimizer/gi/ui'
import { savedTeamOrder } from './TeamOrder'

type SortValueKey = 'name' | 'lastEdit' | 'figure' | 'hasFigure'

const teamSortMap: Record<Exclude<TeamSortKey, 'custom'>, SortValueKey[]> = {
  name: ['name', 'lastEdit'],
  lastEdit: ['lastEdit'],
  teamOptDps: ['hasFigure', 'figure', 'name'],
  currentDps: ['hasFigure', 'figure', 'name'],
  kqmDps: ['hasFigure', 'figure', 'name'],
  teamCost: ['hasFigure', 'figure', 'name'],
}
type FigureSort = 'teamOptDps' | 'currentDps' | 'kqmDps' | 'teamCost'
const isFigureSort = (sortType: TeamSortKey): sortType is FigureSort =>
  sortType === 'teamOptDps' ||
  sortType === 'currentDps' ||
  sortType === 'kqmDps' ||
  sortType === 'teamCost'
/** Kept in the same order whether the list goes up or down: teams without a figure stay last */
const fixedOrder: SortValueKey[] = ['hasFigure', 'name']

/** What a team is sorted by: its DPS where it has one, its cost once it has members */
function figureOf(
  database: ArtCharDatabase,
  teamId: string,
  sortType: FigureSort
): number | undefined {
  const members = teamMemberKeys(
    database,
    database.teams.get(teamId)?.loadoutData ?? []
  )
  if (sortType === 'teamOptDps')
    return teamDps(database, teamId, members).teamOpt
  if (sortType === 'currentDps')
    return teamDps(database, teamId, members).current
  if (sortType === 'kqmDps') return teamDps(database, teamId, members).kqm
  return members.length ? teamCost(database, teamId).total : undefined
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
  const byFigure = isFigureSort(sortType)
  const figures = new Map<string, number>()
  if (byFigure)
    for (const id of teamIds) {
      const figure = figureOf(database, id, sortType)
      if (figure !== undefined) figures.set(id, figure)
    }
  const configs: SortConfigs<SortValueKey, string> = {
    name: (id) => database.teams.get(id)?.name ?? '',
    lastEdit: (id) => database.teams.get(id)?.lastEdit ?? 0,
    figure: (id) => figures.get(id) ?? 0,
    hasFigure: (id) => (figures.has(id) ? 1 : 0),
  }
  return [...teamIds].sort(
    sortFunction(
      teamSortMap[sortType],
      ascending,
      configs,
      byFigure ? fixedOrder : undefined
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
