/*
 * A saved KQM run, packed for the browser's storage (~5 MB for the whole database).
 *
 * A run that played a written rotation holds every attack of it, each with the state of every
 * buff the simulation follows (`states`: {owner, path, value}; `limits`: {owner, path, hits}), in
 * the result and again in the settings it ran with: megabytes of the same few strings. Packed,
 * each buff and each value is written once (`refs`, `values`), every list of states or limits
 * once (`lists`: numbers), and the settings' attacks that are the played ones are not repeated.
 * Unpacking gives the run back exactly, but for its energy traces' CRIT contexts (`critHits`):
 * worked out again with a play, their events keep their keys.
 */

import {
  isObject,
  type PackedRefLists,
  packRefLists,
  unpackRefLists,
} from '../refLists'

/** A packed run (`packKqmRun`): its lists packed (`packRefLists`) */
export interface PackedKqmRun extends PackedRefLists {
  $packed: 1
}

/** The settings' attacks are the result's played ones */
const PLAYED = '$played'

export const isPackedKqmRun = (v: unknown): v is PackedKqmRun =>
  isObject(v) && v['$packed'] === 1 && Array.isArray(v['lists'])

export function packKqmRun(run: Record<string, unknown>): PackedKqmRun {
  // the settings it ran with usually carry the very attacks it played: once is enough
  let source = run
  const result = run['result']
  const settings = run['runTeamOpt']
  const played =
    isObject(result) && isObject(result['played'])
      ? result['played']['attacks']
      : undefined
  if (
    played !== undefined &&
    isObject(settings) &&
    (settings['attacks'] === played ||
      JSON.stringify(settings['attacks']) === JSON.stringify(played))
  )
    source = { ...run, runTeamOpt: { ...settings, attacks: PLAYED } }
  return { $packed: 1, ...packRefLists(source, (k) => k !== 'critHits') }
}

export function unpackKqmRun(packed: PackedKqmRun): Record<string, unknown> {
  const run = unpackRefLists(packed) as Record<string, unknown>
  const settings = run['runTeamOpt']
  if (isObject(settings) && settings['attacks'] === PLAYED) {
    const result = run['result']
    const played =
      isObject(result) && isObject(result['played'])
        ? result['played']['attacks']
        : {}
    run['runTeamOpt'] = { ...settings, attacks: structuredClone(played) }
  }
  return run
}
