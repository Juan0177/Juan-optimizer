import {
  copyKeyOf,
  DBCachedStorage,
  flushAppStorage,
  getAppStorage,
  loadJsonOrB64GzipFromStorage,
  readSavedEntry,
  SandboxStorage,
  takeInEntries,
} from '@genshin-optimizer/common/database'
import { compressToB64GzipAsync } from '@genshin-optimizer/common/util'
import { ArtCharDatabase, migrate } from '@genshin-optimizer/gi/db'
import {
  type Changes,
  changesTo,
  hasSameTexts,
  syncedEntries,
  type Texts,
  withoutDefaultName,
} from './entries'
import { fieldsIn } from './json'
import { changesWithoutGone, isOfRuns, type Stored } from './runs'
import type { Slot } from './versions'

/** What a slot holds, as read at one moment */
export interface Held {
  readonly texts: Texts
  /**
   * The saved copy of a database that is not the active one (`texts` are unpacked from it when they
   * are first asked for)
   */
  readonly copy?: string
}
export const isSameHeld = (a: Held, b: Held) =>
  a.copy === undefined && b.copy === undefined
    ? hasSameTexts(a.texts, b.texts)
    : a.copy === b.copy

/** The databases here */
export interface Device {
  dbVersion(): number
  activeSlot(): Slot
  read(slot: Slot): Held
  /** Whether the site's databases may be changed now, in all of its tabs */
  isFree(): Promise<boolean>
  /**
   * Changes a slot from `held` to `next`, and with the same write what `taken` tells to `id`. False
   * when nothing was changed: the slot is no longer as held, or the player is in the middle of
   * something
   */
  takeIn(slot: Slot, held: Held, next: Texts, id: string): Promise<boolean>
  taken(slot: Slot): string | undefined
  /** Saves `texts` in an empty slot that is not the active one, with what runs found in `from` */
  put(slot: Slot, texts: Texts, from: Slot): Promise<void>
  /** Makes a slot the active one, where neither has anything */
  use(slot: Slot): Promise<void>
  /** `texts` as this site opens them: brought up to date, without what it can't read */
  opened(slot: Slot, texts: Texts, dbVersion: number): Map<string, string>
  /** `texts` of an older database version, brought up to date: with what this site can't read */
  upToDate(texts: Texts, dbVersion: number): Texts
  /** An entry of the active database's storage, or of another one's saved copy */
  stored(key: string): string | undefined
  storedIn(slot: Slot): Stored
  /**
   * Changes entries there, as `make` says at that moment. False when nothing was changed: the player
   * is in the middle of something
   */
  change(make: () => Changes): Promise<boolean>
  /** What the sync noted of the results of a slot's runs (`syncRuns.ts`), kept with the data */
  seen(slot: Slot): Map<string, number>
  see(slot: Slot, seen: ReadonlyMap<string, number>): void
  /** Tells this data from other ones: a new one after they were cleared */
  mark(): Promise<string>
  /**
   * Saves all that was changed here, and that a round has seen it (`isCurrent`); how often that was
   * done (`signs`)
   */
  sign(): Promise<number>
  signs(): number
  /**
   * Whether this tab has heard of all that the last round had, in whichever tab it was: what it has
   * not heard of yet would look undone here. One that saves nothing any longer hears of nothing
   */
  isCurrent(): Promise<boolean>
}

/** A random mark of the data, and a count of what the rounds noted: `<mark>.<count>` */
const MARK = 'driveSync'
/** Whether a storage key is the sync's own, and no data of a database */
export const isSyncKey = (key: string) => key.startsWith(MARK)
/** Whether a sync was set up with these data (known without opening what it keeps) */
export const isMarked = () => getAppStorage().getString(MARK) !== undefined
export async function forgetMark() {
  getAppStorage().removeForKeys(isSyncKey)
  await saved()
}
const takenKey = (slot: Slot) => `${MARK}_${slot}`
const seenKey = (slot: Slot) => `${MARK}Runs_${slot}`

/** Whether this tab saves nothing any longer: a newer version of the site is open in another one */
export const savesNothing = () => {
  const storage = getAppStorage()
  return storage instanceof DBCachedStorage && storage.stopped
}
async function saved() {
  await flushAppStorage()
  const storage = getAppStorage()
  if (storage instanceof DBCachedStorage && storage.error) throw storage.error
  if (savesNothing()) throw new Error('This tab saves nothing any longer')
}

/**
 * `isFree`: whether the player is not in the middle of something in this tab; `isRunElsewhere`:
 * whether another one has a run
 */
export function thisDevice(
  isFree: () => boolean,
  isRunElsewhere: () => Promise<boolean> = async () => false
): Device {
  const activeSlot = () => getAppStorage().getDBIndex()
  const dbVersion = () => getAppStorage().getDBVersion()
  const opened: Device['opened'] = (slot, texts, version) => {
    const storage = new SandboxStorage(Object.fromEntries(texts))
    storage.setDBVersion(version)
    storage.setDBIndex(slot)
    new ArtCharDatabase(slot, storage)
    return syncedEntries(storage.entries)
  }
  const stored = (key: string) => getAppStorage().getString(key)
  const read = (slot: Slot): Held => {
    const storage = getAppStorage()
    if (slot === activeSlot()) return { texts: syncedEntries(storage.entries) }
    const copy = storage.getString(copyKeyOf(slot)) ?? ''
    let texts: Texts | undefined
    return {
      copy,
      get texts() {
        if (!texts) {
          const full = loadJsonOrB64GzipFromStorage(copyKeyOf(slot))
          const entries = syncedEntries(Object.entries(full))
          const { [storage.dbVersionKey]: version = '0' } = full
          texts = copy ? opened(slot, entries, Number(version)) : entries
        }
        return texts
      },
    }
  }
  const marked = () => {
    const [mark, count = '0'] =
      getAppStorage().getString(MARK)?.split('.') ?? []
    return { mark: mark ?? crypto.randomUUID(), count: Number(count) }
  }
  const signed = (): [string, string] => {
    const { mark, count } = marked()
    return [MARK, `${mark}.${count + 1}`]
  }
  const sign = async () => {
    getAppStorage().setString(...signed())
    await saved()
    return marked().count
  }
  /** A copy as it is saved, with what else of the slot stays: its filters, its runs' results */
  const packed = (slot: Slot, texts: Texts, rest: Record<string, string>) => {
    const storage = new SandboxStorage({ ...rest })
    const before = syncedEntries(storage.entries)
    for (const [key, text] of [
      ...changesTo(texts, before, (k) => rest[k]),
      ...changesWithoutGone(
        (team) => texts.has(team),
        (k) => rest[k]
      ),
    ])
      if (text === null) storage.remove(key)
      else storage.setString(key, text)
    storage.setDBVersion(dbVersion())
    storage.setDBIndex(slot)
    return compressToB64GzipAsync(Object.fromEntries(storage.entries))
  }
  return {
    dbVersion,
    activeSlot,
    read,
    isFree: async () => isFree() && !(await isRunElsewhere()),
    opened,
    upToDate(texts, version) {
      if (version === dbVersion()) return texts
      const storage = new SandboxStorage(Object.fromEntries(texts))
      storage.setDBVersion(version)
      migrate(storage)
      return syncedEntries(storage.entries)
    },
    taken: (slot) => getAppStorage().getString(takenKey(slot)),
    async takeIn(slot, held, next, id) {
      const changes: Changes =
        held.copy === undefined
          ? changesTo(next, held.texts, stored)
          : [
              [
                copyKeyOf(slot),
                await packed(
                  slot,
                  next,
                  loadJsonOrB64GzipFromStorage(copyKeyOf(slot))
                ),
              ],
            ]
      // (nothing may come between these two and the write)
      if (
        (await isRunElsewhere()) ||
        !isFree() ||
        !isSameHeld(read(slot), held)
      )
        return false
      if (held.copy === undefined)
        changes.push(...changesWithoutGone((team) => next.has(team), stored))
      takeInEntries([...changes, [takenKey(slot), id], signed()])
      await saved()
      return true
    },
    async put(slot, texts, from) {
      const all =
        from === activeSlot()
          ? getAppStorage().entries
          : Object.entries(loadJsonOrB64GzipFromStorage(copyKeyOf(from)))
      const runs = Object.fromEntries(all.filter(([key]) => isOfRuns(key)))
      const copy = await packed(slot, withoutDefaultName(texts), runs)
      takeInEntries([[copyKeyOf(slot), copy]])
      await saved()
    },
    async use(slot) {
      const storage = getAppStorage()
      storage.setDBIndex(slot)
      await saved()
      // (the page is loaded again as it hears of this)
      takeInEntries([[storage.dbIndexKey, String(slot)]])
    },
    stored,
    storedIn(slot) {
      if (slot === activeSlot()) return stored
      const copy = loadJsonOrB64GzipFromStorage(copyKeyOf(slot))
      return (key) => copy[key]
    },
    async change(make) {
      if ((await isRunElsewhere()) || !isFree()) return false
      takeInEntries(make())
      await saved()
      return true
    },
    seen: (slot) =>
      new Map(
        Object.entries(fieldsIn(stored(seenKey(slot)))) as [string, number][]
      ),
    see(slot, seen) {
      const text = JSON.stringify(Object.fromEntries(seen))
      getAppStorage().setString(seenKey(slot), text)
    },
    async mark() {
      if (!getAppStorage().getString(MARK)) await sign()
      return marked().mark
    },
    sign,
    signs: () => marked().count,
    isCurrent: async () =>
      !savesNothing() &&
      (await readSavedEntry(MARK)) === getAppStorage().getString(MARK),
  }
}
