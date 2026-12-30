import { compactRunText } from '@genshin-optimizer/gi/db'
import type { Device } from './device'
import { unpack } from './pack'
import type { RunFile } from './runFiles'
import {
  changesWith,
  type FoundRun,
  foundIn,
  isForTeam,
  placeOf,
  type Run,
  runsIn,
  type Stored,
  teamIn,
} from './runs'
import {
  alone,
  lastOnes,
  runsFor,
  savedName,
  sendRuns,
  timed,
} from './sendRuns'
import { isBetaSite, readsAllOf } from './site'
import { type Env, isInOrder, type SlotResult } from './sync'
import type { Slot } from './versions'

/*
 * The round for what runs found, after the databases' own (`sync.ts`): for the database in use, once
 * that is in order. Of two results of the same place (`placeOf`) the later one is the team's last,
 * whichever device it is from, and each device takes it in. One that is gone here (discarded, say)
 * stays on the others, and does not come back.
 *
 * The beta site takes in what the released one found, not the other way round: it has characters and
 * gear that the released one doesn't.
 */

const REMOVED_AT_ONCE = 8
/** A deleted team, or the characters it had, can come back: with an earlier version of the database, say */
const GONE_AFTER = 30 * 24 * 60 * 60_000

/** What a page knows of its last rounds */
export interface RunsMemory {
  /** The results here then: when each became its team's */
  known: ReadonlyMap<string, number>
  /** What was read of Drive's files and is still to be taken in */
  read: Map<string, FoundRun>
  /** Those that can't be read or saved: not tried again */
  failed: Set<string>
}
export const newRunsMemory = (): RunsMemory => ({
  known: new Map(),
  read: new Map(),
  failed: new Set(),
})

export interface RunsLeft {
  /** The next round goes on with it */
  hasMore: boolean
  /** Some are to be taken in, but the player is in the middle of something */
  isWaiting: boolean
}

export async function syncRuns(
  env: Env,
  databases: ReadonlyMap<Slot, SlotResult>
): Promise<RunsLeft> {
  const { device, drive, runs, site } = env
  const slot = device.activeSlot()
  if (!isInOrder(databases.get(slot)))
    return { hasMore: false, isWaiting: false }
  const isActive = () => device.activeSlot() === slot
  const stored: Stored = (key) => (isActive() ? device.stored(key) : undefined)
  const inTime = timed(env)

  let seen = seenBy(device, slot)
  device.see(slot, seen)
  const isNews = (file: RunFile) =>
    file.at > (seen.get(placeOf(file)) ?? 0) &&
    !runs.failed.has(file.file) &&
    readsAllOf(site, file.site) &&
    file.dbVersion === device.dbVersion() &&
    isForTeam(file, stored)
  const news = lastOnes(runsFor(env, slot)).filter(isNews)
  const isAllRead = await inTime(news, async (file) => {
    if (runs.read.has(file.file)) return
    const found = await alone(env, file.file, () => read(env, file))
    if (found) runs.read.set(file.file, found)
  })
  const isTaken =
    !runs.read.size ||
    (await device.change(() => {
      if (!isActive()) return []
      // (as it is now: the player can have made a run since)
      seen = seenBy(device, slot)
      const found = news
        .filter(isNews)
        .flatMap(({ file }) => runs.read.get(file) ?? [])
      for (const { run } of found) seen.set(placeOf(run), run.at)
      device.see(slot, seen)
      return changesWith(found, stored)
    }))
  if (isTaken) runs.read.clear()

  runs.known = new Map(runsIn(stored).map((run) => [placeOf(run), run.at]))
  const isAllSent = await sendRuns(env, slot, stored, inTime)

  const hasMore = !isAllRead || !isAllSent
  if (!hasMore)
    await Promise.all(
      outdated(env, slot)
        .slice(0, REMOVED_AT_ONCE)
        .map((file) => drive.remove(file).catch(() => undefined))
    )
  return { hasMore, isWaiting: !isTaken }
}

/**
 * When the last result that this device had of each place became the team's: of those here, and of
 * those gone since
 */
function seenBy({ stored, seen }: Device, slot: Slot): Map<string, number> {
  const all = new Map(
    [...seen(slot)].filter(([place]) => stored(teamIn(place)) !== undefined)
  )
  for (const run of runsIn(stored)) {
    const place = placeOf(run)
    all.set(place, Math.max(all.get(place) ?? 0, run.at))
  }
  return all
}

/**
 * The files that are no longer kept: a later one took their place (one that Drive lists: another that
 * was saved from here can be gone since). After a while those of a team that is gone too, or that has
 * later results with other characters. How old they are goes by Drive's clock
 */
function outdated({ drive, recent }: Env, slot: Slot): RunFile[] {
  const files = drive.listedRuns().filter((file) => file.slot === slot)
  const released = files.filter(({ site }) => !isBetaSite(site))
  const lastOfEach = (placeIn?: (run: Run) => string) =>
    new Set([...lastOnes(files, placeIn), ...lastOnes(released, placeIn)])
  const ofPlaces = lastOfEach()
  const ofTeams = lastOfEach(({ kind, team }) => `${kind} ${team}`)
  const teams = recent.get(slot)?.drive
  const newest = Math.max(...files.map(({ savedAt }) => savedAt))
  return files.filter(
    (file) =>
      !ofPlaces.has(file) ||
      (newest - file.savedAt > GONE_AFTER &&
        (!ofTeams.has(file) || teams?.has(file.team) === false))
  )
}

async function read({ drive }: Env, file: RunFile): Promise<FoundRun> {
  const texts = await unpack(await drive.read(file))
  const result = texts.get('result')
  // (one that an older version of the site saved is far larger, and all are kept in memory)
  if (result) texts.set('result', await compactRunText(result))
  const found = foundIn(file, texts)
  if (!found || savedName(found.run) !== savedName(file))
    throw new Error('Not the result it is said to be')
  return found
}
