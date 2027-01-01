import { withIndexedDb } from '@genshin-optimizer/common/database'
import { awakeTimeout } from '@genshin-optimizer/common/util'
import type { Account } from './drive'
import type { Changes } from './entries'
import type { PackedChanges } from './pack'

/*
 * What this device knows of the sync, in a database of its own (not with the site's settings: those
 * go along with a feedback message).
 */

/** The access to the player's Drive. Nothing in it works without the site's Worker */
export interface Auth {
  /** The Worker's own form of Google's answer, and the key that says it was given to this device */
  grant: string
  key: string
  token?: string
  /** When `token` ends */
  until?: number
}

/** A database as it was in this device's last round, here and in Drive */
export interface SlotState {
  account: string
  /** The app storage it is of: its mark there (another one, or none: the data were cleared) */
  mark: string
  /**
   * How often that was signed by then (`Device.sign`). A storage signed less often lost its last
   * changes: the device went off before they were on its disk
   */
  signs: number
  /** The app storage lost its last changes, and this database was not looked at since */
  isCutOff?: boolean
  /** The version in Drive that this device goes by, and whose changes that has (see `versions.ts`) */
  version: string
  has: readonly string[]
  /** That version's file in Drive, where this device knows it */
  file?: string
  /** Under which name this device saves its versions */
  writer: string
  /** What it takes to read all of that version, and what this device read it with (see `site.ts`) */
  site: string
  reader: string
  dbVersion: number
  packed: ArrayBuffer
  /** The entries that are otherwise here than in it: what this site can't read, or reads so */
  own: PackedChanges | Changes
  /** Set while some of it is still to be taken in, with the entries that are otherwise till then */
  behind?: {
    /** The app storage has this too once all is taken in (see `Device.takeIn`) */
    id: string
    own: PackedChanges | Changes
    /** What this device had till then is among the earlier versions, since `savedAt` */
    isSetAside: boolean
    /** For the player, once it is (see `Taken`) */
    from: string
    isReplaced: boolean
  }
  savedAt: number
  /** The saved copy it is of, for a database that is not the active one */
  copy?: string
}
export interface SlotNotes {
  state?: SlotState
  /** What it is once a version being saved is in Drive: also when this device never hears that it is */
  sending?: SlotState
}

interface Kept {
  auth: Auth
  /** On the way to Google and back */
  pending: { key: string; at: number }
  account: Account
  [slot: `slot${number}`]: SlotNotes
}

const NAME = 'stellar-drive'
const STORE = 'kv'
/** How long opening it may take: a round that fails is tried again, one that waits is not */
const OPEN_TIMEOUT_MS = 10_000

const openIn = (factory: IDBFactory): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const fail = () => reject(new Error('The sync data would not open'))
    const endLate = awakeTimeout(fail, OPEN_TIMEOUT_MS)
    const request = factory.open(NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      endLate()
      resolve(request.result)
    }
    request.onerror = () => {
      endLate()
      reject(request.error)
    }
    request.onblocked = fail
  })

const transact = <T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T> | undefined
): Promise<T | undefined> =>
  new Promise<T | undefined>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode)
    const request = act(transaction.objectStore(STORE))
    transaction.oncomplete = () => resolve(request?.result)
    // (a request's error is not the transaction's yet when it gets here: `onabort` follows)
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('The sync data were cut off'))
  }).finally(() => db.close())

async function use<T>(
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T> | undefined
): Promise<T | undefined> {
  const attempt = (db: IDBDatabase) => transact(db, mode, act)
  const db = await withIndexedDb(openIn)
  // (Safari ends the transactions of a page it puts to sleep: once more, with a new connection)
  return attempt(db).catch(async () => attempt(await withIndexedDb(openIn)))
}

export const kept = {
  get: <K extends keyof Kept>(key: K): Promise<Kept[K] | undefined> =>
    use('readonly', (store) => store.get(key)),
  async set<K extends keyof Kept>(key: K, value: Kept[K]): Promise<void> {
    await use('readwrite', (store) => store.put(value, key))
  },
  async remove(...keys: (keyof Kept)[]): Promise<void> {
    await use('readwrite', (store) => {
      for (const key of keys) store.delete(key)
      return undefined
    })
  },
  async clear(): Promise<void> {
    await use('readwrite', (store) => store.clear())
  },
}
/** Ends the sync on this device where all its data are deleted: else they would come back from Drive */
export const forgetSync = () => kept.clear()
