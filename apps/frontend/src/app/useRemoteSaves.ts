import type {
  DBStorage,
  DbSlot,
  KVBatch,
} from '@genshin-optimizer/common/database'
import {
  followRemoteSaves,
  getAppStorage,
  slotOfCopy,
} from '@genshin-optimizer/common/database'
import { openSavedSlot, withSlot } from '@genshin-optimizer/common/database-ui'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { isSyncKey } from '@genshin-optimizer/gi/drive-sync'
import { followAppBusy, isAppBusy } from '@genshin-optimizer/gi/ui'
import { useEffect, useRef } from 'react'

/** How long after another tab's last save this one builds its database again */
const SETTLE_MS = 500
/** Storage methods that change something (a database left behind still saving through them) */
const WRITES = new Set<PropertyKey>([
  'set',
  'setString',
  'remove',
  'removeForKeys',
  'copyFrom',
  'clear',
  'setDBVersion',
  'setDBIndex',
])

/**
 * Another tab saved, or the sync took in what another device did: this tab's databases are built
 * again from the saves, held in the storage already (`followRemoteSaves`), so its pages show them
 * without a reload. Another database becoming the active one, or a newer database version, reloads
 * the page. Neither while a run goes on (it has the database it started with): after it, once the tab
 * is shown.
 */
export function useRemoteSaves(
  dbIndex: DbSlot,
  databases: ArtCharDatabase[],
  setDatabases: (databases: ArtCharDatabase[]) => void
) {
  const latest = useRef(databases)
  latest.current = databases
  useEffect(() => {
    const dirty = new Set<DbSlot>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let reload = false
    const rebuild = () => {
      clearTimeout(timer)
      if (isAppBusy() || document.visibilityState !== 'visible') return
      if (reload) {
        window.location.reload()
        return
      }
      if (!dirty.size) return
      let next = latest.current
      for (const slot of dirty) {
        if (slot !== dbIndex) {
          next = withSlot(next, slot - 1, () =>
            openSavedSlot(ArtCharDatabase, slot)
          )
          continue
        }
        const old = next[slot - 1]
        const database = new ArtCharDatabase(slot, getAppStorage())
        next = withSlot(next, slot - 1, () => database)
        // (work still holding the old one, e.g. a search ending now, saves as before; this one
        // is built again with it)
        old.storage = retired(old.storage, slot)
      }
      dirty.clear()
      setDatabases(next)
    }
    const schedule = () => {
      if (!dirty.size && !reload) return
      clearTimeout(timer)
      timer = setTimeout(rebuild, SETTLE_MS)
    }
    const retired = (storage: DBStorage, slot: DbSlot): DBStorage =>
      new Proxy(storage, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver)
          if (typeof value !== 'function') return value
          return (...args: unknown[]) => {
            const result = value.apply(target, args)
            if (WRITES.has(prop)) {
              dirty.add(slot)
              schedule()
            }
            return result
          }
        },
      })
    // (`isOwn`: put in the storage by this tab, all at once. Nothing may change the older databases
    // in between: they would save what they hold over it)
    const onSave = ({ clear, entries }: KVBatch, isOwn: boolean) => {
      const next = isOwn ? rebuild : schedule
      if (entries.some(([key]) => key === 'dbIndex' || key === 'db_ver')) {
        reload = true
        next()
        return
      }
      if (clear) dirty.add(dbIndex)
      for (const [key] of entries) {
        if (isSyncKey(key)) continue
        const other = slotOfCopy(key)
        // (its own copy, from when it was last left: not what it holds now)
        if (other !== dbIndex) dirty.add(other ?? dbIndex)
      }
      next()
    }
    const onShown = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    const stopSaves = followRemoteSaves(onSave)
    const stopBusy = followAppBusy(() => {
      if (!isAppBusy()) schedule()
    })
    document.addEventListener('visibilitychange', onShown)
    return () => {
      stopSaves()
      stopBusy()
      document.removeEventListener('visibilitychange', onShown)
      clearTimeout(timer)
    }
  }, [dbIndex, setDatabases])
}
