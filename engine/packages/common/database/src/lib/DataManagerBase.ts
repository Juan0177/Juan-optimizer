import { deepFreeze } from '@genshin-optimizer/common/util'
import type { TriggerString } from './common'
import type { Database } from './Database'

let lastTime = 0
/** Never the same twice, here or in another database, and in the order they are made */
function newSuffix(): string {
  lastTime = Math.max(Date.now(), lastTime + 1)
  const [random] = crypto.getRandomValues(new Uint32Array(1))
  return `${lastTime.toString(36)}${random.toString(36).padStart(7, '0')}`
}

export class DataManagerBase<
  CacheKey extends string,
  DataKey extends string,
  CacheValue extends StorageValue,
  StorageValue,
  DatabaseType extends Database,
> {
  database: DatabaseType
  /**
   * The "list name" when an DataManagerBase is exported to GO data
   */
  dataKey: DataKey

  constructor(database: DatabaseType, goKey: DataKey) {
    this.database = database
    this.dataKey = goKey
  }

  data: Partial<Record<CacheKey, CacheValue>> = {}
  listeners: Partial<Record<CacheKey, DataManagerCallback<CacheKey>[]>> = {}
  anyListeners: DataManagerCallback<CacheKey>[] = []

  toStorageKey(key: CacheKey): string {
    return key
  }
  toCacheKey(key: string): CacheKey {
    return key as CacheKey
  }
  validate(obj: unknown, _key: CacheKey): StorageValue | undefined {
    return obj as StorageValue
  }
  toCache(storageObj: StorageValue, id: CacheKey): CacheValue | undefined {
    return { ...storageObj, id } as CacheValue
  }
  deCache(cacheObj: CacheValue): StorageValue {
    const { id, ...storageObj } = cacheObj as any
    return storageObj
  }
  followAny(callback: DataManagerCallback<CacheKey>): () => void {
    this.anyListeners.push(callback)
    return () => {
      this.anyListeners = this.anyListeners.filter((cb) => cb !== callback)
    }
  }
  follow(key: CacheKey, callback: DataManagerCallback<CacheKey>) {
    if (!key) return () => {}
    if (this.listeners[key]) this.listeners[key]?.push(callback)
    else this.listeners[key] = [callback]
    return () => {
      this.listeners[key] = this.listeners[key]?.filter((cb) => cb !== callback)
      if (!this.listeners[key]?.length) delete this.listeners[key]
    }
  }
  // Caching and freezing keys, values and entries to be immutable references for useSyncExternalStore
  cachedKeys: readonly CacheKey[] | undefined = undefined
  get keys() {
    if (!this.cachedKeys)
      this.cachedKeys = Object.freeze(
        Object.keys(this.data)
      ) as readonly CacheKey[]
    return this.cachedKeys
  }
  cachedValues: readonly CacheValue[] | undefined = undefined
  get values() {
    if (!this.cachedValues)
      this.cachedValues = Object.freeze(
        Object.values(this.data)
      ) as readonly CacheValue[]
    return this.cachedValues
  }
  cachedEntries: readonly [CacheKey, CacheValue][] | undefined = undefined
  get entries() {
    if (!this.cachedEntries)
      this.cachedEntries = Object.freeze(
        Object.entries(this.data)
      ) as readonly [CacheKey, CacheValue][]
    return this.cachedEntries
  }
  get(key: CacheKey | '' | undefined): CacheValue | undefined {
    return key ? this.data[key] : undefined
  }
  getStorage(key: CacheKey): StorageValue {
    return this.database.storage.get(this.toStorageKey(key))
  }
  set(
    key: CacheKey,
    valueOrFunc:
      | Partial<StorageValue>
      | ((v: StorageValue) => Partial<StorageValue> | void | false),
    notify = true
  ): boolean {
    const old = this.getStorage(key)
    if (typeof valueOrFunc === 'function' && !old) {
      this.trigger(key, 'invalid', valueOrFunc)
      return false
    }
    const value =
      typeof valueOrFunc === 'function'
        ? (valueOrFunc(old) ?? old)
        : valueOrFunc
    if (value === false) return false
    const validated = this.validate({ ...(old ?? {}), ...value }, key)
    if (!validated) {
      this.trigger(key, 'invalid', value)
      return false
    }
    const cached = this.toCache(validated, key)
    if (!cached) {
      this.trigger(key, 'invalid', value)
      return false
    }
    this.setCached(key, cached)
    if (!old && notify) this.trigger(key, 'new', cached)
    return true
  }
  /** Validate and store a full entry without merging fields from any previous entry at `key`. */
  replace(key: CacheKey, value: Partial<StorageValue>, notify = true): boolean {
    const existed = key in this.data
    const validated = this.validate(value, key)
    if (!validated) {
      this.trigger(key, 'invalid', value)
      return false
    }
    const cached = this.toCache(validated, key)
    if (!cached) {
      this.trigger(key, 'invalid', value)
      return false
    }
    this.setCached(key, cached)
    if (!existed && notify) this.trigger(key, 'new', cached)
    return true
  }
  /** Store an entry that has already passed `validate`, avoiding a duplicate validation pass. */
  setValidated(key: CacheKey, validated: StorageValue, notify = true): boolean {
    const existed = key in this.data
    const cached = this.toCache(validated, key)
    if (!cached) {
      this.trigger(key, 'invalid', validated)
      return false
    }
    this.setCached(key, cached)
    if (!existed && notify) this.trigger(key, 'new', cached)
    return true
  }
  copyCacheFrom(other: this) {
    this.data = { ...other.data }
    this.cachedKeys = undefined
    this.cachedValues = undefined
    this.cachedEntries = undefined
  }
  setCached(key: CacheKey, cached: CacheValue) {
    this.hold(key, deepFreeze(cached))
    this.saveStorageEntry(key, cached)
    this.trigger(key, 'update', cached)
  }
  /** Puts a (frozen) entry in the data only: what of it is saved is in the storage already */
  protected hold(key: CacheKey, cached: CacheValue) {
    // (a new key, notified or not: an import's silent `set` must not leave `keys` stale)
    if (!(key in this.data)) this.cachedKeys = undefined
    this.data[key] = cached
    this.cachedValues = undefined
    this.cachedEntries = undefined
  }
  /** Trigger update event */
  trigger(key: CacheKey, reason: TriggerString, object?: any) {
    this.database.changes++
    if (reason === 'new' || reason === 'remove') {
      this.cachedKeys = undefined
      this.cachedValues = undefined
      this.cachedEntries = undefined
    }
    if (reason === 'update') {
      this.cachedValues = undefined
      this.cachedEntries = undefined
    }
    this.listeners[key]?.forEach((cb) => cb(key, reason, object))
    this.anyListeners.forEach((cb) => cb(key, reason, object))
  }
  remove(key: CacheKey, notify = true) {
    const rem = this.data[key]
    if (!rem) return rem
    delete this.data[key]
    this.cachedKeys = undefined
    this.cachedValues = undefined
    this.cachedEntries = undefined
    this.removeStorageEntry(key)

    if (notify) this.trigger(key, 'remove', rem)
    return rem
  }
  get goKeySingle() {
    if (this.dataKey.endsWith('s')) return this.dataKey.slice(0, -1)
    return this.dataKey
  }
  generateKey(): string {
    return `${this.goKeySingle}_${newSuffix()}`
  }

  clear() {
    for (const key in this.data) {
      this.remove(key)
    }
  }
  removeStorageEntry(key: CacheKey) {
    this.database.storage.remove(this.toStorageKey(key))
  }
  saveStorageEntry(key: CacheKey, cached: CacheValue) {
    this.database.storage.set(this.toStorageKey(key), this.deCache(cached))
  }
  clearStorage() {
    for (const key in this.data) this.removeStorageEntry(key)
  }
  saveStorage() {
    Object.entries(this.data).forEach(([k, v]) =>
      this.saveStorageEntry(k as CacheKey, v as CacheValue)
    )
  }
}
export type DataManagerCallback<Arg> = (
  key: Arg,
  reason: TriggerString,
  object: any
) => void
