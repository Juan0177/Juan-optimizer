export const dbVersionKeys = ['db_ver'] as const
export type DbVersionKey = (typeof dbVersionKeys)[number]

export const dbIndexKeys = ['dbIndex'] as const
export type DbIndexKey = (typeof dbIndexKeys)[number]

export type StorageType = 'go'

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
  getDBIndex(): 1 | 2 | 3 | 4
  setDBIndex(ind: 1 | 2 | 3 | 4): void
}
