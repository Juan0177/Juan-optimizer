import { TEAM_KQM_RUNS_KEPT } from '@genshin-optimizer/gi/db'
import { DriveError } from './drive'
import { pack } from './pack'
import type { RunFile } from './runFiles'
import {
  type FoundRun,
  isForTeam,
  placeOf,
  RUN_KINDS,
  type Run,
  readRun,
  runsIn,
  type Stored,
} from './runs'
import { isBetaSite } from './site'
import type { Env } from './sync'
import type { Slot } from './versions'

/*
 * Saves in Drive what runs found here: of each database the newest results, one for each place
 * (`placeOf`).
 */

/** How many of each kind Drive has for a database: as many of KQM's as the site keeps */
const KEPT = TEAM_KQM_RUNS_KEPT
const AT_ONCE = 4
/** What is not done after so long is left to the next round: the databases come first */
const LONG = 8_000

/** A database's results in Drive, for this site: the released one leaves those of the beta alone */
export const runsFor = ({ drive, site }: Env, slot: Slot): RunFile[] =>
  drive
    .runs()
    .filter(
      (file) =>
        file.slot === slot && (isBetaSite(site) || !isBetaSite(file.site))
    )

export const savedName = (run: Run) => `${placeOf(run)} ${run.at}`

/** Saves those of `stored`, a database's storage, that Drive doesn't have. Whether that was all */
export function sendRuns(
  env: Env,
  slot: Slot,
  stored: Stored,
  inTime = timed(env)
): Promise<boolean> {
  const unsent = lastOnes<Run>([
    ...runsFor(env, slot),
    ...runsIn(stored),
  ]).filter(
    (run) =>
      !('file' in run) &&
      !env.runs.failed.has(savedName(run)) &&
      isForTeam(run, stored)
  )
  return inTime(unsent, async (run) => {
    const found = readRun(run, stored)
    if (found) await alone(env, savedName(run), () => save(env, slot, found))
  })
}

async function save(
  { drive, device, site }: Env,
  slot: Slot,
  { run, texts }: FoundRun
) {
  const file = { ...run, slot, site, dbVersion: device.dbVersion() }
  await drive.saveRun(file, await pack(texts))
}

/** In the same order on every device (`file`: two of the same moment) */
function newestFirst(a: Run & { file?: string }, b: Run & { file?: string }) {
  const [first = '', second = ''] = [a.file, b.file]
  return b.at - a.at || Number(first < second) - Number(first > second)
}

/** The last result of each place, and of those the newest ones that Drive keeps */
export function lastOnes<T extends Run>(
  runs: readonly T[],
  placeIn: (run: T) => string = placeOf
): T[] {
  const last = new Map<string, T>()
  for (const run of [...runs].sort(newestFirst))
    if (!last.has(placeIn(run))) last.set(placeIn(run), run)
  return RUN_KINDS.flatMap((kind) =>
    [...last.values()].filter((run) => run.kind === kind).slice(0, KEPT)
  )
}

/** What goes wrong with one of them does not keep the others from it. Drive fails for all */
export async function alone<T>(
  { runs }: Env,
  name: string,
  act: () => Promise<T>
): Promise<T | undefined> {
  try {
    return await act()
  } catch (e) {
    const problem = e instanceof DriveError ? e.problem : 'other'
    // (another device just removed it, and the next list is without it. Else it is tried again)
    if (problem === 'missing') return undefined
    if (problem !== 'other') throw e
    console.error(e)
    runs.failed.add(name)
    return undefined
  }
}

/**
 * Does what it can in the time that a round has, a few at once and a few in any case (a slow device
 * can take all of it to get ready). Whether that was all
 */
export function timed({ now }: Env, long = LONG) {
  const until = now() + long
  return async <T>(all: readonly T[], act: (one: T) => Promise<unknown>) => {
    for (let i = 0; i < all.length; i += AT_ONCE) {
      if (i && now() > until) return false
      // (none goes on after a round that breaks off with another one)
      const done = await Promise.allSettled(all.slice(i, i + AT_ONCE).map(act))
      for (const one of done) if (one.status === 'rejected') throw one.reason
    }
    return true
  }
}
