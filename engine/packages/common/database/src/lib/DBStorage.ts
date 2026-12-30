export const dbVersionKeys = ['db_ver'] as const
export type DbVersionKey = (typeof dbVersionKeys)[number]

export const dbIndexKeys = ['dbIndex'] as const
export type DbIndexKey = (typeof dbIndexKeys)[number]

export type StorageType = 'go'

/** The databases a player can have, each in a slot of its own */
export const DB_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
export type DbSlot = (typeof DB_SLOTS)[number]
const COPY = 'extraDatabase_'
/** Where the database of a slot that is not the active one is saved */
export const copyKeyOf = (slot: DbSlot) => `${COPY}${slot}`
/** The slot whose saved copy that is (none: the key is no copy's) */
export const slotOfCopy = (key: string): DbSlot | undefined =>
  DB_SLOTS.find((slot) => key === copyKeyOf(slot))

/** Moves an entry that can't be read out of the way: whoever looks into it still finds it */
export function setAside(storage: DBStorage, key: string, text: string) {
  console.error(`"${key}" can't be read: it is kept as "broken_${key}"`)
  storage.remove(key)
  storage.setString(`broken_${key}`, text)
}

export interface DBStorage {
  keys: string[]
  entries: [key: string, value: string][]
  dbVersionKey: DbVersionKey
  dbIndexKey: DbIndexKey

  get(key: string): any | undefined
  set(key: string, value: unknown): void

  getString(key: string): string | undefined
  setString(key: string, value: string): void
  remove(key: string): void
  removeForKeys(shouldRemove: (key: string) => boolean): void

  copyFrom(other: DBStorage): void
  clear(): void
  getDBVersion(): number
  setDBVersion(version: number): void
  getDBIndex(): DbSlot
  setDBIndex(ind: DbSlot): void
}
