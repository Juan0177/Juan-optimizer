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
  compressToB64Gzip,
  compressToB64GzipAsync,
  unzipFromB64Gzip,
} from '@genshin-optimizer/common/util'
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

/**
 * What a stored run says in plain JSON: one for no members. Another tab can still have a version of
 * the site from before runs were compressed, and that drops a run it can't read, but leaves one for
 * another line-up alone
 */
const FOR_NOBODY = { teamOpt: {}, result: { builds: {}, weapons: {} } }
const stored = (gzip: string) => JSON.stringify({ ...FOR_NOBODY, gzip })

/** A run as the storage keeps it: packed, and compressed to an eighth of that */
export const textOfRun = (run: Record<string, unknown>): string =>
  stored(compressToB64Gzip(packKqmRun(run)))
/** The run that a stored text is (undefined: none) */
export function runInText(text: string): unknown {
  try {
    const { gzip, ...plain } = JSON.parse(text)
    const run = gzip ? JSON.parse(unzipFromB64Gzip(gzip)) : plain
    return isPackedKqmRun(run) ? unpackKqmRun(run) : run
  } catch {
    return undefined
  }
}
/** A stored text as this version keeps it (older ones did not compress it), off the main thread */
export async function compactRunText(text: string): Promise<string> {
  const run = JSON.parse(text)
  return run.gzip ? text : stored(await compressToB64GzipAsync(run))
}
