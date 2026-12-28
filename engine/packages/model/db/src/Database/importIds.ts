import type { ArtCharDatabase } from './ArtCharDatabase'
import type { IGO } from './exim'
import { isObject } from './refLists'

type FileEntry = Record<string, unknown> & { id: string }

const isText = (value: unknown): value is string => typeof value === 'string'

/** The id that an entry has in a file */
export const idInFile = (entry: unknown): string | undefined =>
  isObject(entry) && isText(entry['id']) && entry['id']
    ? entry['id']
    : undefined

/** The entries of a list in a file that have an id */
export const fileEntries = (entries: unknown): FileEntry[] =>
  Array.isArray(entries) ? entries.filter(idInFile) : []

/** An older id with a count in it (`build_3`), which other databases have for something else */
export const isCounted = (id: string) => /_\d+$/.test(id)

/** `value` with other ids for those of `ids`, wherever they stand in it */
export function withIds<T>(value: T, ids: ReadonlyMap<string, string>): T {
  const walk = (value: unknown): unknown => {
    if (isText(value)) return ids.get(value) ?? value
    if (Array.isArray(value)) return value.map(walk)
    if (!isObject(value)) return value
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        ids.get(key) ?? key,
        walk(child),
      ])
    )
  }
  return ids.size ? (walk(value) as T) : value
}

const inFile = (good: IGO, { dataKey }: { dataKey: string }) =>
  fileEntries(good[dataKey])

const loadoutIds = (loadoutData: unknown) =>
  Array.isArray(loadoutData)
    ? loadoutData.flatMap((datum) =>
        isObject(datum) && isText(datum['teamCharId'])
          ? [datum['teamCharId']]
          : []
      )
    : []

/**
 * Tells whether an entry of the file is the one with its id here. A counted id says so only for
 * - a team of the same name and characters,
 * - a loadout of a team that both have, with its settings and results,
 * - where both have a team: a saved build, or a loadout that is in no team here, of the same name
 *   and character.
 */
function sameEntries(
  good: IGO,
  { teams, teamChars, builds, buildTcs, optConfigs }: ArtCharDatabase
) {
  const same = new Set<string>()
  const isSame = (id: string) => !isCounted(id) || same.has(id)

  const loadouts = new Map(
    inFile(good, teamChars).map((loadout) => [loadout.id, loadout])
  )
  const listed = (characters: unknown[]) => [...characters].sort().join()
  let hasSameTeam = false
  for (const team of inFile(good, teams)) {
    const here = teams.get(team.id)
    if (!here) continue
    const members = loadoutIds(team['loadoutData'])
    const membersHere = loadoutIds(here.loadoutData)
    if (
      isCounted(team.id) &&
      (team['name'] !== here.name ||
        listed(members.map((id) => loadouts.get(id)?.['key'])) !==
          listed(membersHere.map((id) => teamChars.get(id)?.key)))
    )
      continue
    same.add(team.id)
    hasSameTeam ||= members.length > 0
    for (const id of members)
      if (
        membersHere.includes(id) &&
        loadouts.get(id)?.['key'] === teamChars.get(id)?.key
      )
        same.add(id)
  }
  if (hasSameTeam) {
    const inTeams = new Set(
      teams.values.flatMap(({ loadoutData }) => loadoutIds(loadoutData))
    )
    for (const { id, name, key } of loadouts.values()) {
      const here = teamChars.get(id)
      if (here?.name === name && here?.key === key && !inTeams.has(id))
        same.add(id)
    }
    for (const kind of [builds, buildTcs])
      for (const { id, name, characterKey } of inFile(good, kind)) {
        const here = kind.get(id)
        if (here?.name === name && here?.characterKey === characterKey)
          same.add(id)
      }
  }

  const addOwn = (id: unknown, here: string | undefined) => {
    if (isText(id) && id === here) same.add(id)
  }
  for (const { id, optConfigId } of loadouts.values())
    if (isSame(id)) addOwn(optConfigId, teamChars.get(id)?.optConfigId)
  for (const { id, generatedBuildListId } of inFile(good, optConfigs))
    if (isSame(id))
      addOwn(generatedBuildListId, optConfigs.get(id)?.generatedBuildListId)
  return isSame
}

/**
 * Adds to `ids` a new id for each entry of the file that is something else than what has its id
 * here: an import only ever replaces the same thing. (Artifacts and weapons are told by what they
 * are: `GearDataManager`)
 */
export function addNewIds(
  good: IGO,
  database: ArtCharDatabase,
  ids: Map<string, string>
) {
  const isSame = sameEntries(good, database)
  for (const kind of [
    database.teams,
    database.teamChars,
    database.builds,
    database.buildTcs,
    database.optConfigs,
    database.generatedBuildList,
  ])
    for (const { id } of inFile(good, kind))
      if (!isSame(id) && kind.get(id)) ids.set(id, kind.generateKey())
}
