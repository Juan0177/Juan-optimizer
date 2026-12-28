import type { DBStorage } from './DBStorage'

export class Database {
  storage: DBStorage
  /** Counts the changes to its data: the same number, the same data */
  changes = 0
  constructor(storage: DBStorage) {
    this.storage = storage
  }
  /** A step of housekeeping, for when the page is idle; false: nothing is left to do */
  tidy(): boolean {
    return false
  }
  toExtraLocalDB() {}
  toExtraLocalDBAsync(): Promise<void> {
    this.toExtraLocalDB()
    return Promise.resolve()
  }
}
