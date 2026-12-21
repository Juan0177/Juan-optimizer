import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useCallback, useSyncExternalStore } from 'react'
import { useDatabase } from './useDatabase'

type DBMeta = ReturnType<ArtCharDatabase['dbMeta']['get']>

const sameExceptLastEdit = (a: DBMeta, b: DBMeta) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  keys.delete('lastEdit')
  for (const key of keys)
    if (a[key as keyof DBMeta] !== b[key as keyof DBMeta]) return false
  return true
}
const stable = new WeakMap<object, DBMeta>()

/**
 * The database's settings. Every save stamps their lastEdit, so the object stays the same until
 * another setting changes: a page reading the gender is not redrawn by each save (lastEdit here
 * can be behind: read it from `database.dbMeta`).
 */
export function useDBMeta() {
  const database = useDatabase()
  const entry = database?.dbMeta
  return (
    useSyncExternalStore(
      useCallback(
        (onChange: () => void) =>
          entry?.follow((r) => r === 'update' && onChange()),
        [entry]
      ),
      () => {
        const next = entry.get()
        const prev = stable.get(entry)
        if (prev && sameExceptLastEdit(prev, next)) return prev
        stable.set(entry, next)
        return next
      }
    ) ?? { gender: 'F' }
  )
}
