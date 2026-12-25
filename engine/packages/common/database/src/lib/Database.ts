import type { DBStorage } from './DBStorage'

export class Database {
  storage: DBStorage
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
