import {
  type Database,
  type DBStorage,
  getAppStorage,
  loadJsonOrB64GzipFromStorage,
  SandboxStorage,
  type StorageType,
} from '@genshin-optimizer/common/database'
import { useEffect, useState } from 'react'

type Slot = 1 | 2 | 3 | 4
type OpenDatabase<DB> = new (dbIndex: Slot, dbStorage: DBStorage) => DB

/** Opens the database of a slot that is not the active one, from its saved copy */
export function openSavedSlot<DB extends Database>(
  DatabaseClass: OpenDatabase<DB>,
  slot: Slot,
  storageType?: StorageType
) {
  const name = `${storageType ? `${storageType}_` : ''}extraDatabase_${slot}`
  return new DatabaseClass(
    slot,
    new SandboxStorage(loadJsonOrB64GzipFromStorage(name), storageType)
  )
}

/**
 * The slots with another database at `index`, opened when it is first asked for: only the settings
 * page needs the ones that are not active. (`[...slots]` asks for them all: change one with this)
 */
export function withSlot<DB>(slots: DB[], index: number, open: () => DB): DB[] {
  let database: DB | undefined
  const next: DB[] = Object.defineProperties(
    [],
    Object.getOwnPropertyDescriptors(slots) as unknown as PropertyDescriptorMap
  )
  return Object.defineProperty(next, index, {
    configurable: true,
    enumerable: true,
    get: () => (database ??= open()),
  })
}

export function useDatabases<DB extends Database>(
  DatabaseClass: OpenDatabase<DB>,
  dbIndex: number,
  storageType?: StorageType
) {
  // (opening tells the other tabs nothing: the storage tells them as it saves)
  const state = useState(() =>
    ([1, 2, 3, 4] as const).reduce(
      (slots, slot) =>
        withSlot(slots, slot - 1, () =>
          // the active database works on the app's storage (IndexedDB, or localStorage before it)
          slot === dbIndex
            ? new DatabaseClass(slot, getAppStorage())
            : openSavedSlot(DatabaseClass, slot, storageType)
        ),
      [] as DB[]
    )
  )

  const active = state[0][dbIndex - 1]
  useEffect(() => {
    let cancelIdle = () => {}
    const next = () => {
      if (active.tidy()) cancelIdle = whenIdle(next)
    }
    const timer = setTimeout(() => {
      cancelIdle = whenIdle(next)
    }, TIDY_AFTER_MS)
    return () => {
      clearTimeout(timer)
      cancelIdle()
    }
  }, [active])

  return state
}

/** The page has settled by then, its other pages fetched */
const TIDY_AFTER_MS = 8000

/** Runs `fn` once the browser is idle, however long that takes. Returns a cancel function. */
function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn)
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(fn, 500)
  return () => clearTimeout(id)
}
