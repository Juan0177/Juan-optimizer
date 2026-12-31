import { awakeTimeout } from '@genshin-optimizer/common/util'
import {
  DBCachedStorage,
  type KVBackend,
  type KVBatch,
} from './DBCachedStorage'
import { DBLocalStorage } from './DBLocalStorage'
import {
  copyKeyOf,
  type DBStorage,
  type DbSlot,
  type StorageType,
} from './DBStorage'
import { withIndexedDb } from './indexedDb'
import { SandboxStorage } from './SandboxStorage'
import {
  JOURNAL_KEY,
  keepJournal,
  outdateJournal,
  savedJournal,
  setJournal,
} from './storageJournal'

/*
 * The app's storage: the active database's entries and the other databases' copies
 * (`extraDatabase_N`). Kept in IndexedDB (the browser's database: no 5 MB limit as localStorage
 * has), held in memory while the app runs (`DBCachedStorage`).
 *
 * The first start with IndexedDB moves the data out of localStorage: every entry is copied in
 * one transaction (all or nothing), with a backup of exactly what localStorage held, then read
 * back and compared value for value; only when every value matches are the entries removed from
 * localStorage. Anything short of that leaves localStorage as it was and the app runs on it as
 * before (the move is tried again next start). This device's settings (`keepLocal`) stay in
 * localStorage, where the app reads them directly.
 *
 * Changes are saved as they are made. A browser can drop a write still under way when the page
 * closes, so then (and when the page is hidden) what is not confirmed saved also goes to a small
 * journal in localStorage (written at once), put into IndexedDB first thing at the next start.
 * Only the tab that saved last keeps a journal, and what another tab saves since goes from it.
 *
 * Several tabs can be open, and they keep each other up to date: each save is sent to the others
 * (a BroadcastChannel), which hold it as it is now (`applyRemote`, nothing saved again) and tell
 * the site (`followRemoteSaves`: it builds its database again from them). `newTabKey` tells the
 * tabs of older builds, which stop (the site shows the other-tab page); a value starting with
 * `sync:` is one this build sends its saves with. Data still in localStorage (to move, or run on),
 * or a site build opening here for the first time, stop the others as the tab opens.
 */

/** IndexedDB stores: the entries; facts about the move ("moved"); the backup taken by the move */
const KV = 'kv'
const META = 'meta'
const BACKUP = 'backup'
/**
 * Set in localStorage once the data is in IndexedDB. From then on, an IndexedDB that will not open
 * is an error (the app would otherwise start on an empty localStorage and look like the data
 * were lost).
 */
export const MOVED_KEY = 'go_storage'
const MOVED = 'indexeddb'
/** In localStorage: the tab that saved last (its id): only it keeps a journal */
const TAB_KEY = 'go_storage_tab'
/** In localStorage: the site's build that last opened here (`build`) */
const BUILD_KEY = 'go_storage_build'
/** localStorage keys of the storage itself: never moved */
const OWN_KEYS = [MOVED_KEY, JOURNAL_KEY, TAB_KEY, BUILD_KEY]
/** How long opening IndexedDB may take before the app gives up on it */
const OPEN_TIMEOUT_MS = 10000
/**
 * Data that would not open or be read are tried again after each of these (ms): Firefox keeps a
 * big value in a file of its own, which a virus scanner can hold for a moment
 */
const AGAIN_MS = [300, 1000, 2500]
/** When moving, how long an older tab (told this one opened) has to stop writing to localStorage */
const OLDER_TAB_MS = 100

/** Whether the app has kept data here before (known before its storage is open) */
export const hasStoredData = () => readLocal(MOVED_KEY) === MOVED

export type AppStorageKind = 'indexeddb' | 'localStorage'

let appStorage: DBStorage | undefined
let appKind: AppStorageKind = 'localStorage'
let backend: IdbBackend | undefined
type RemoteListener = (batch: KVBatch, isOwn: boolean) => void
const remoteListeners = new Set<RemoteListener>()

/**
 * Calls `listener` after another tab's save is held here (its keys and values, as that tab saved
 * them), and after `takeInEntries` (`isOwn`); the returned function stops it
 */
export function followRemoteSaves(listener: RemoteListener) {
  remoteListeners.add(listener)
  return () => {
    remoteListeners.delete(listener)
  }
}

function tellListeners(batch: KVBatch, isOwn: boolean) {
  for (const listener of remoteListeners) listener(batch, isOwn)
}

/**
 * Puts entries from elsewhere (the player's Google Drive) in the storage, as another tab's save is:
 * the site builds its databases again from them. They are saved, and sent to the other tabs, as any
 * change made here
 */
export function takeInEntries(entries: KVBatch['entries']) {
  const storage = getAppStorage()
  for (const [key, value] of entries)
    if (value === null) storage.remove(key)
    else storage.setString(key, value)
  tellListeners({ clear: false, entries }, true)
}

/**
 * An entry as it is saved now, with this tab's own changes. Another tab may have saved it a moment
 * ago: then it is newer than what is held here (`getAppStorage`)
 */
export async function readSavedEntry(key: string): Promise<string | undefined> {
  await flushAppStorage()
  return backend ? backend.read(key) : getAppStorage().getString(key)
}

/** The app's storage (before `openAppStorage`, and in tests: localStorage, as before) */
export function getAppStorage(): DBStorage {
  if (!appStorage)
    appStorage =
      typeof localStorage === 'undefined'
        ? new SandboxStorage()
        : new DBLocalStorage(localStorage)
  return appStorage
}
/** Where the app's data are kept */
export function getAppStorageKind(): AppStorageKind {
  return appKind
}
/** Saves the changes not saved yet (they are saved within moments anyway) */
export function flushAppStorage(): Promise<void> {
  return appStorage instanceof DBCachedStorage
    ? appStorage.flush()
    : Promise.resolve()
}
/** Another tab took over: saves this one's changes so far, and none after */
export function stopAppStorage(): Promise<void> {
  return appStorage instanceof DBCachedStorage
    ? appStorage.stop()
    : Promise.resolve()
}
/** Removes all the app's data (and the backup the move took), and waits until it is saved */
export async function clearAppStorage(): Promise<void> {
  getAppStorage().clear()
  await flushAppStorage()
  await backend?.clearBackup().catch(() => undefined)
}

/** IndexedDB holds the data but would not open */
export class StorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `The browser's database (IndexedDB) would not open: ${cause instanceof Error ? cause.message : String(cause)}`
    )
    this.name = 'StorageUnavailableError'
  }
}

export interface OpenAppStorageOptions {
  /** The IndexedDB database's name */
  name: string
  /** localStorage keys that stay there: this device's settings, which the app reads directly */
  keepLocal: (key: string) => boolean
  /** The localStorage key other tabs watch: a tab writes it as it saves, and they stop */
  newTabKey?: string
  /**
   * The site's build: the first time one opens here it stops the other tabs too (older builds,
   * which stopped others as they opened, do not tell theirs saves)
   */
  build?: string
  /**
   * The data are in IndexedDB, which takes long to open (10 s): it is waited for all the same, as
   * nothing else has them
   */
  onSlow?: (error: Error) => void
  /** Whether the app can go on without a value that can't be read, as it can be found again */
  isSpare?: (key: string) => boolean
  storageType?: StorageType
}
export interface OpenedAppStorage {
  storage: DBStorage
  kind: AppStorageKind
  /** How many entries this start moved out of localStorage */
  moved: number
}

/**
 * Opens the app's storage, moving the data out of localStorage the first time (see above).
 * Throws `StorageUnavailableError` only when the data are in IndexedDB and it will not open.
 */
export async function openAppStorage({
  name,
  keepLocal,
  newTabKey,
  build,
  onSlow,
  isSpare,
  storageType,
}: OpenAppStorageOptions): Promise<OpenedAppStorage> {
  const hadNewTabKey = newTabKey ? readLocal(newTabKey) !== null : false
  const moved = hasStoredData()
  const newBuild = build !== undefined && readLocal(BUILD_KEY) !== build
  // (the data still in localStorage, or a new build: older tabs stop now, none of them may write
  // while the data move or without telling this one)
  if (newTabKey && (!moved || newBuild))
    try {
      localStorage.removeItem(newTabKey)
      localStorage.setItem(newTabKey, 'debug')
    } catch {
      // (the tab check is best effort)
    }
  if (newBuild)
    try {
      localStorage.setItem(BUILD_KEY, build)
    } catch {
      // (asked again next time)
    }
  const tab = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  const channel =
    typeof BroadcastChannel === 'undefined'
      ? undefined
      : new BroadcastChannel(`${name}:saves`)
  const announce = () => announceSave(tab, newTabKey, !!channel)
  const share = (batch: KVBatch) => {
    outdateJournal(tab, batch)
    try {
      channel?.postMessage({ tab, batch } satisfies SaveMessage)
    } catch (e) {
      console.error(e)
    }
  }
  const onLocalStorage = (): OpenedAppStorage => {
    appStorage = new DBLocalStorage(localStorage, storageType)
    appKind = 'localStorage'
    return { storage: appStorage, kind: appKind, moved: 0 }
  }

  let db: IDBDatabase
  try {
    db = moved
      ? await tryAgain(() => openDatabase(name, onSlow))
      : await openDatabase(name)
  } catch (e) {
    if (moved) throw new StorageUnavailableError(e)
    console.error(e)
    return onLocalStorage()
  }

  let count = 0
  try {
    const meta = await getMeta(db)
    if (!meta) {
      // Only wait for an older tab to stop writing when one may exist or localStorage has data to move.
      if (hadNewTabKey || hasMovableLocal(keepLocal))
        await new Promise((resolve) => setTimeout(resolve, OLDER_TAB_MS))
      const result = await moveIn(db, keepLocal)
      if (result) {
        removeLocal(result)
        count = result.length
      }
    } else {
      // (moved before: localStorage is never read for them again. Any still there, left by a
      // start that stopped before tidying, or written since by an older version, go)
      const left = meta.keys.filter(
        (key) => !keepLocal(key) && readLocal(key) !== null
      )
      if (left.length || !moved) removeLocal(left.map((key) => [key, '']))
    }
  } catch (e) {
    console.error(e)
    db.close()
    if (moved) throw new StorageUnavailableError(e)
    return onLocalStorage()
  }

  let entries: [string, string][] = []
  try {
    // (a journal left by a page that closed with changes not confirmed saved: they go in first)
    const replayed = await replayJournal(db)
    if (replayed) {
      announce()
      share(replayed)
    }
    // (another tab saving as this one reads: read again, after its write)
    for (let read = 0; read < 3; read++) {
      const seen = newTabKey && readLocal(newTabKey)
      entries = await tryAgain((isLast) =>
        readAll(db).catch((e) => readEach(db, e, isLast ? isSpare : undefined))
      )
      if (!newTabKey || readLocal(newTabKey) === seen) break
    }
  } catch (e) {
    db.close()
    throw new StorageUnavailableError(e)
  }
  backend = new IdbBackend(name, db, () => storage.entries)
  const storage: DBCachedStorage = new DBCachedStorage(
    entries,
    announcingBackend(backend, {
      announce,
      share,
      stopped: () => storage.stopped,
      // (its data are saved already)
      quiet: (key) => key === copyKeyOf(storage.getDBIndex()),
    }),
    storageType
  )
  if (channel)
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!isSaveMessage(data) || data.tab === tab || storage.stopped) return
      if (storage.applyRemote(data.batch)) tellListeners(data.batch, false)
    }
  appStorage = storage
  appKind = 'indexeddb'
  keepFromEviction()
  if (typeof window !== 'undefined')
    keepJournal(storage, tab, () => readLocal(TAB_KEY) === tab)
  return { storage, kind: appKind, moved: count }
}

/** A tab's save, as it sends it to the others */
interface SaveMessage {
  tab: string
  batch: KVBatch
}
const isSaveMessage = (data: unknown): data is SaveMessage =>
  typeof data === 'object' &&
  data !== null &&
  typeof (data as SaveMessage).tab === 'string' &&
  typeof (data as SaveMessage).batch?.clear === 'boolean' &&
  Array.isArray((data as SaveMessage).batch.entries)

/**
 * Saves through `backend`: the other tabs are told first (`announce`), and sent the batch once it
 * is saved (`share`). Not a stopped storage's last save: it was told by another tab, which must not
 * be told back. Nor a batch of only `quiet` keys (copies of data saved already).
 */
export function announcingBackend(
  backend: KVBackend,
  {
    announce,
    share,
    stopped,
    quiet = () => false,
  }: {
    announce: () => void
    share: (batch: KVBatch) => void
    stopped: () => boolean
    quiet?: (key: string) => boolean
  }
): KVBackend {
  return {
    write(batch) {
      const told =
        !stopped() &&
        (batch.clear || batch.entries.some(([key]) => !quiet(key)))
      if (told) announce()
      const written = backend.write(batch)
      // (a failed save is tried again with newer changes: sent then)
      if (told)
        written.then(
          () => share(batch),
          () => undefined
        )
      return written
    },
    replace: (key, from, to) =>
      backend.replace?.(key, from, to) ?? Promise.resolve(),
  }
}

let saves = 0
/**
 * This tab saves: it keeps the journal from now on (not as it opens: an older tab saving still
 * needs its own), and the tabs of older builds stop (`sync`: this build's tabs get the save itself)
 */
function announceSave(
  tab: string,
  newTabKey: string | undefined,
  sync: boolean
) {
  try {
    localStorage.setItem(TAB_KEY, tab)
    // (a new value each time: the other tabs' storage event fires only on a change)
    if (newTabKey)
      localStorage.setItem(newTabKey, `${sync ? 'sync:' : ''}${tab}:${++saves}`)
  } catch {
    // (the tab check is best effort)
  }
}

/** Puts a journal's changes into IndexedDB (in one transaction), then removes it; the changes put in */
async function replayJournal(db: IDBDatabase): Promise<KVBatch | undefined> {
  const journal = savedJournal()
  if (journal) {
    const tx = db.transaction(KV, 'readwrite')
    const kv = tx.objectStore(KV)
    if (journal.clear) kv.clear()
    for (const [key, value] of journal.entries)
      if (value === null) kv.delete(key)
      else kv.put(value, key)
    await completion(tx)
  }
  setJournal(undefined)
  return journal && { clear: journal.clear, entries: journal.entries }
}

/**
 * Asks the browser not to clear the site's data when the disk runs low. Only where it is decided
 * without asking (Chromium browsers: by how the site is used); Firefox would show a prompt.
 */
function keepFromEviction() {
  try {
    if (!('userAgentData' in navigator)) return
    void navigator.storage
      ?.persisted?.()
      .then((persisted) => persisted || navigator.storage.persist())
      .catch(() => undefined)
  } catch {
    // (best effort)
  }
}

/** Removes the moved entries from localStorage, then marks the data as in IndexedDB */
function removeLocal(entries: [string, string][]) {
  for (const [key] of entries)
    try {
      localStorage.removeItem(key)
    } catch {
      // (left in localStorage: the data in IndexedDB are used either way)
    }
  // (set last: with localStorage full, it fits only once the entries are gone)
  try {
    localStorage.setItem(MOVED_KEY, MOVED)
  } catch (e) {
    console.error(e)
  }
}

function hasMovableLocal(keepLocal: (key: string) => boolean): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key !== null && !OWN_KEYS.includes(key) && !keepLocal(key))
        return true
    }
  } catch {
    return false
  }
  return false
}

function readLocal(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

interface Meta {
  at: number
  keys: string[]
}

/**
 * Copies localStorage's entries (all but `keepLocal`'s) into IndexedDB in one transaction, with a
 * backup of them, then reads them back. Resolves to the entries moved, or `undefined` when another
 * tab moved them first. Throws (and leaves IndexedDB as it was) unless every value read back is
 * the same as localStorage's.
 */
async function moveIn(
  db: IDBDatabase,
  keepLocal: (key: string) => boolean
): Promise<[string, string][] | undefined> {
  const entries: [string, string][] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key === null || OWN_KEYS.includes(key) || keepLocal(key)) continue
    const value = localStorage.getItem(key)
    if (value !== null) entries.push([key, value])
  }
  const at = Date.now()
  const tx = db.transaction([KV, META, BACKUP], 'readwrite')
  let wrote = false
  // (the check and the writes in one transaction: two tabs starting at once cannot both move)
  const check = tx.objectStore(META).get('moved')
  check.onsuccess = () => {
    if (check.result) return
    wrote = true
    const kv = tx.objectStore(KV)
    kv.clear()
    for (const [key, value] of entries) kv.put(value, key)
    tx.objectStore(BACKUP).put({ at, from: 'localStorage', entries }, 'move')
    tx.objectStore(META).put(
      { at, keys: entries.map(([key]) => key) } satisfies Meta,
      'moved'
    )
  }
  await completion(tx)
  if (!wrote) return undefined

  if (entries.length) {
    const saved = new Map(await readAll(db))
    if (
      saved.size !== entries.length ||
      entries.some(([key, value]) => saved.get(key) !== value)
    ) {
      const undo = db.transaction([KV, META, BACKUP], 'readwrite')
      undo.objectStore(KV).clear()
      undo.objectStore(META).delete('moved')
      undo.objectStore(BACKUP).delete('move')
      await completion(undo)
      throw new Error(
        "The data copied to the browser's database did not match: they stay in localStorage"
      )
    }
  }
  return entries
}

async function getMeta(db: IDBDatabase): Promise<Meta | undefined> {
  const tx = db.transaction(META, 'readonly')
  const meta = (await request(tx.objectStore(META).get('moved'))) as
    | Meta
    | undefined
  return meta && Array.isArray(meta.keys) ? meta : undefined
}

/**
 * A database opened again can be a new one, without the data: a private window's end with the
 * browser's process that keeps them, others when the browser's data are cleared. What the page
 * holds goes in then, else only what changes from here on would be there at the next start.
 */
async function fillIfNew(db: IDBDatabase, held: () => [string, string][]) {
  const tx = db.transaction([KV, META], 'readwrite')
  const check = tx.objectStore(META).get('moved')
  check.onsuccess = () => {
    if (check.result) return
    const kv = tx.objectStore(KV)
    for (const [key, value] of held()) kv.put(value, key)
    tx.objectStore(META).put(
      { at: Date.now(), keys: [] } satisfies Meta,
      'moved'
    )
  }
  await completion(tx)
}

async function readAll(db: IDBDatabase): Promise<[string, string][]> {
  const tx = db.transaction(KV, 'readonly')
  const store = tx.objectStore(KV)
  const [keys, values] = await Promise.all([
    request(store.getAllKeys()),
    request(store.getAll()),
  ])
  return keys.map((key, i) => [String(key), String(values[i])])
}

/**
 * Every entry read on its own, as one that can't be read (`cause`) fails them all. Throws when
 * there are such entries, unless the app can do without them.
 */
async function readEach(
  db: IDBDatabase,
  cause: unknown,
  isSpare?: OpenAppStorageOptions['isSpare']
): Promise<[string, string][]> {
  const store = db.transaction(KV, 'readonly').objectStore(KV)
  const entries = new Map<string, string>()
  const unread: string[] = []
  await Promise.all(
    (await request(store.getAllKeys())).map(
      (key) =>
        new Promise<void>((resolve) => {
          const req = store.get(key)
          req.onsuccess = () => {
            entries.set(String(key), String(req.result))
            resolve()
          }
          req.onerror = (event) => {
            // (else the error ends the transaction, and the reads after it)
            event.preventDefault()
            unread.push(String(key))
            resolve()
          }
        })
    )
  )
  // (the active database's own copy, from when it was last left: not read while it is active)
  const ownCopy = copyKeyOf(Number(entries.get('dbIndex') ?? 1) as DbSlot)
  const missing = unread.filter((key) => key !== ownCopy)
  if (!missing.length) return [...entries]
  const names = new Set(missing.map((key) => key.replace(/\d+$/, '#')).sort())
  const why = `${cause instanceof Error ? cause.message : String(cause)} (${[...names].join(', ')})`
  if (!isSpare || !missing.every(isSpare)) throw new Error(why)
  console.error(new Error(`Left out what could not be read: ${why}`))
  return [...entries]
}

async function tryAgain<T>(
  attempt: (isLast: boolean) => Promise<T>
): Promise<T> {
  for (const wait of AGAIN_MS)
    try {
      return await attempt(false)
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  return attempt(true)
}

/** Rejects when it takes too long, or only says so where the caller waits (`onSlow`) */
const openDatabase = (name: string, onSlow?: (error: Error) => void) =>
  withIndexedDb((factory) => openWith(factory, name, onSlow))

function openWith(
  factory: IDBFactory,
  name: string,
  onSlow?: (error: Error) => void
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const endLate = awakeTimeout(
      () => (onSlow ?? reject)(new Error('Opening took too long')),
      OPEN_TIMEOUT_MS
    )
    const fail = (e: unknown) => {
      endLate()
      reject(e)
    }
    let open: IDBOpenDBRequest
    try {
      open = factory.open(name, 1)
    } catch (e) {
      fail(e)
      return
    }
    open.onupgradeneeded = () => {
      const db = open.result
      for (const store of [KV, META, BACKUP])
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store)
    }
    open.onsuccess = () => {
      endLate()
      resolve(open.result)
    }
    open.onerror = () => fail(open.error)
  })
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function completion(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () =>
      reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'))
  })
}

/** Saves batches to IndexedDB, opening it again if the browser closed it */
class IdbBackend implements KVBackend {
  private db: IDBDatabase | undefined
  constructor(
    private name: string,
    db: IDBDatabase,
    /** All that this page holds */
    private held: () => [string, string][]
  ) {
    this.watch(db)
  }
  async write({ clear, entries }: KVBatch): Promise<void> {
    const db = await this.connection()
    let tx: IDBTransaction
    try {
      tx = db.transaction(KV, 'readwrite')
    } catch (e) {
      // (closed under us: opened again on the next try)
      this.db = undefined
      throw e
    }
    const kv = tx.objectStore(KV)
    if (clear) kv.clear()
    for (const [key, value] of entries)
      if (value === null) kv.delete(key)
      else kv.put(value, key)
    await completion(tx)
  }
  async read(key: string): Promise<string | undefined> {
    const db = await this.connection()
    return request(db.transaction(KV, 'readonly').objectStore(KV).get(key))
  }
  async replace(key: string, from: string, to: string) {
    const db = await this.connection()
    const tx = db.transaction(KV, 'readwrite')
    const kv = tx.objectStore(KV)
    const saved = kv.get(key)
    saved.onsuccess = () => {
      if (saved.result === from) kv.put(to, key)
    }
    await completion(tx)
  }
  async clearBackup() {
    const db = await this.connection()
    const tx = db.transaction(BACKUP, 'readwrite')
    tx.objectStore(BACKUP).clear()
    await completion(tx)
  }
  private async connection() {
    if (!this.db) {
      const db = await openDatabase(this.name)
      try {
        await fillIfNew(db, this.held)
      } catch (e) {
        db.close()
        throw e
      }
      this.watch(db)
    }
    return this.db as IDBDatabase
  }
  private watch(db: IDBDatabase) {
    this.db = db
    db.onclose = () => {
      if (this.db === db) this.db = undefined
    }
    db.onversionchange = () => {
      db.close()
      if (this.db === db) this.db = undefined
    }
  }
}
