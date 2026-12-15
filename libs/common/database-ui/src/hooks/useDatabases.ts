import {
  type Database,
  type DBStorage,
  getAppStorage,
  loadJsonOrB64GzipFromStorage,
  SandboxStorage,
  type StorageType,
} from '@genshin-optimizer/common/database'
import { useEffect, useRef, useState } from 'react'

export function useDatabases<DB extends Database>(
  DatabaseClass: new (dbIndex: 1 | 2 | 3 | 4, dbStorage: DBStorage) => DB,
  dbIndex: number,
  storageType?: StorageType
) {
  // (opening tells the other tabs nothing: the storage tells them as it saves)
  const state = useState(() =>
    ([1, 2, 3, 4] as const).map((index) => {
      // the active database works on the app's storage (IndexedDB, or localStorage before it)
      if (index === dbIndex) return new DatabaseClass(index, getAppStorage())
      const dbName = `${storageType ? `${storageType}_` : ''}extraDatabase_${index}`
      const dbObj = loadJsonOrB64GzipFromStorage(dbName)
      return new DatabaseClass(index, new SandboxStorage(dbObj, storageType))
    })
  )

  // Refresh the compressed per-slot copies (`extraDatabase_N`, which also persists migrations of
  // the other slots) once the page is idle instead of before the first render: serializing and
  // gzipping a whole database takes ~100 ms on a desktop and several times that on a phone.
  // A database that was replaced in the meantime (import, swap) is skipped, so a stale object
  // can never overwrite newer data.
  const latest = useRef(state[0])
  latest.current = state[0]
  useEffect(() => {
    const initial = latest.current
    let cancelled = false
    let cancelIdle = () => {}
    const queue = [...initial]
    const next = () => {
      if (cancelled) return
      const db = queue.shift()
      if (!db) return
      if (!latest.current.includes(db)) {
        cancelIdle = whenIdle(next)
        return
      }
      void db
        .toExtraLocalDBAsync()
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) cancelIdle = whenIdle(next)
        })
    }
    cancelIdle = whenIdle(next)
    return () => {
      cancelled = true
      cancelIdle()
    }
  }, [])

  return state
}

/** Run `fn` when the browser is idle (at most ~2 s later). Returns a cancel function. */
function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout: 2000 })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(fn, 200)
  return () => clearTimeout(id)
}
