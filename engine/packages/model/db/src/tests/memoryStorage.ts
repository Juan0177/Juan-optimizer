/**
 * A localStorage for tests in the node environment, its items own properties as in a browser
 * (DBLocalStorage lists them with Object.keys). Node 26's own global needs a backing file and reads
 * as unusable without one, so this one always replaces it.
 */
class MemoryStorage {
  private get items(): Record<string, string> {
    return this as unknown as Record<string, string>
  }
  get length() {
    return Object.keys(this).length
  }
  clear() {
    for (const key of Object.keys(this)) delete this.items[key]
  }
  getItem(key: string) {
    return Object.hasOwn(this, key) ? this.items[key] : null
  }
  key(index: number) {
    return Object.keys(this)[index] ?? null
  }
  removeItem(key: string) {
    delete this.items[key]
  }
  setItem(key: string, value: string) {
    this.items[key] = String(value)
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  value: new MemoryStorage(),
  configurable: true,
  writable: true,
})
