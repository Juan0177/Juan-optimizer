import {
  zodArray,
  zodBoolean,
  zodEnumWithDefault,
  zodFilteredArray,
  zodString,
} from '@genshin-optimizer/common/database'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { z } from 'zod'
import type { ArtCharDatabase } from '../ArtCharDatabase'
import { DataEntry } from '../DataEntry'

export const teamSortKeys = [
  'name',
  'lastEdit',
  'teamOptDps',
  'currentDps',
  'kqmDps',
  'teamCost',
  'custom',
] as const
export type TeamSortKey = (typeof teamSortKeys)[number]

const displayTeamSchema = z.object({
  ascending: zodBoolean(),
  sortType: zodEnumWithDefault(teamSortKeys, teamSortKeys[0]),
  charKeys: zodFilteredArray(allCharacterKeys, []),
  searchTerm: zodString(),
  showVersions: zodBoolean(),
  /** The teams' ids in the player's own order (`custom`) */
  teamOrder: zodArray(z.unknown()).transform((ids) => [
    ...new Set(ids.filter((id): id is string => typeof id === 'string')),
  ]),
  /** One team a row, instead of as many as fit */
  listView: zodBoolean(),
  groupByOnField: zodBoolean(),
  /** The groups folded to their heading, by their on-field DPS (`none`: teams without members) */
  closedGroups: zodFilteredArray([...allCharacterKeys, 'none'] as const, []),
})
export type IDisplayTeamEntry = z.infer<typeof displayTeamSchema>

function initialState(): IDisplayTeamEntry {
  return displayTeamSchema.parse({})
}

export class DisplayTeamEntry extends DataEntry<
  'display_team',
  'display_team',
  IDisplayTeamEntry,
  IDisplayTeamEntry
> {
  constructor(database: ArtCharDatabase) {
    super(database, 'display_team', initialState, 'display_team')
  }
  override validate(obj: unknown): IDisplayTeamEntry | undefined {
    const result = displayTeamSchema.safeParse(obj)
    return result.success ? result.data : undefined
  }
}
