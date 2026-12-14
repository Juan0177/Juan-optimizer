/*
 * A team in a database export, its played attacks packed (`packRefLists`): Team optimize's and
 * KQM's attack lists are most of an export, the same buff states written in every attack. They
 * move to `packedAttacks`, beside `teamOpt`, which keeps every setting: a reader that does not
 * know the field (Genshin Optimizer, an older version) imports the team without the lists, never
 * misreads them. A team whose lists would not come back exactly stays as it is.
 */
import {
  isObject,
  type PackedRefLists,
  packRefLists,
  unpackRefLists,
} from '../refLists'

/** A team's packed lists: `data` holds `attacks` (Team optimize's) and `kqm` (KQM's) */
export interface PackedTeamAttacks extends PackedRefLists {
  $packed: 1
}

const isPacked = (v: unknown): v is PackedTeamAttacks =>
  isObject(v) &&
  v['$packed'] === 1 &&
  Array.isArray(v['refs']) &&
  Array.isArray(v['values']) &&
  Array.isArray(v['lists']) &&
  isObject(v['data'])

/** The same data, whatever the order of its fields */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => same(x, b[i]))
    )
  if (!isObject(a) || !isObject(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && same(a[k], b[k]))
  )
}

/** `team` (as exported) with its attack lists in `packedAttacks`, when they unpack exactly */
export function packTeamAttacks<T>(team: T): T {
  if (!isObject(team) || !isObject(team['teamOpt'])) return team
  const { attacks, kqm, ...settings } = team['teamOpt']
  const kqmAttacks = isObject(kqm) ? kqm['attacks'] : undefined
  if (attacks === undefined && kqmAttacks === undefined) return team
  const lists = {
    ...(attacks !== undefined ? { attacks } : {}),
    ...(kqmAttacks !== undefined ? { kqm: kqmAttacks } : {}),
  }
  const packed: PackedTeamAttacks = { $packed: 1, ...packRefLists(lists) }
  // (as the export is read back: JSON)
  const json = <V>(v: V): V => JSON.parse(JSON.stringify(v))
  if (!same(unpackRefLists(json(packed)), json(lists))) return team
  const { attacks: _, ...kqmSettings } = isObject(kqm) ? kqm : {}
  return {
    ...team,
    teamOpt: { ...settings, ...(isObject(kqm) ? { kqm: kqmSettings } : {}) },
    packedAttacks: packed,
  }
}

/** `team` (as imported) with the attack lists of its `packedAttacks` back in `teamOpt` */
export function unpackTeamAttacks<T>(team: T): T {
  if (!isObject(team) || !('packedAttacks' in team)) return team
  const { packedAttacks, ...rest } = team
  const teamOpt = rest['teamOpt']
  if (!isPacked(packedAttacks) || !isObject(teamOpt)) return rest as T
  let lists: unknown
  try {
    lists = unpackRefLists(packedAttacks)
  } catch {
    return rest as T
  }
  if (!isObject(lists)) return rest as T
  const kqm = teamOpt['kqm']
  return {
    ...rest,
    teamOpt: {
      ...teamOpt,
      ...('attacks' in lists ? { attacks: lists['attacks'] } : {}),
      ...('kqm' in lists && isObject(kqm)
        ? { kqm: { ...kqm, attacks: lists['kqm'] } }
        : {}),
    },
  } as T
}
