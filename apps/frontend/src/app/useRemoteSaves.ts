import type { DBStorage, KVBatch } from '@genshin-optimizer/common/database'
import {
  followRemoteSaves,
  getAppStorage,
  loadJsonOrB64GzipFromStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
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
 * Another tab saved: this tab's databases are built again from its saves, held in the storage
 * already (`followRemoteSaves`), so its pages show them without a reload. Not while a run goes on
 * (it has the database it started with): after it. Another database becoming the active one, or a
 * newer database version, reloads the page once it is shown.
 */
export function useRemoteSaves(
  dbIndex: 1 | 2 | 3 | 4,
  databases: ArtCharDatabase[],
  setDatabases: (databases: ArtCharDatabase[]) => void
) {
  const latest = useRef(databases)
  latest.current = databases
  useEffect(() => {
    const dirty = new Set<1 | 2 | 3 | 4>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let reload = false
    const rebuild = () => {
      timer = undefined
      if (reload) {
        if (document.visibilityState === 'visible') window.location.reload()
        return
      }
      if (!dirty.size || isAppBusy()) return
      const next = [...latest.current]
      for (const slot of dirty) {
        const old = next[slot - 1]
        next[slot - 1] =
          slot === dbIndex
            ? new ArtCharDatabase(slot, getAppStorage())
            : new ArtCharDatabase(
                slot,
                new SandboxStorage(
                  loadJsonOrB64GzipFromStorage(`extraDatabase_${slot}`)
                )
              )
        // (work still holding the old one, e.g. a search ending now, saves as before; this one
        // is built again with it)
        if (slot === dbIndex && old) old.storage = retired(old.storage, slot)
      }
      dirty.clear()
      setDatabases(next)
    }
    const schedule = () => {
      if (!dirty.size && !reload) return
      clearTimeout(timer)
      timer = setTimeout(rebuild, SETTLE_MS)
    }
    const retired = (storage: DBStorage, slot: 1 | 2 | 3 | 4): DBStorage =>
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
    const onSave = ({ clear, entries }: KVBatch) => {
      if (entries.some(([key]) => key === 'dbIndex' || key === 'db_ver')) {
        reload = true
        schedule()
        return
      }
      if (clear) dirty.add(dbIndex)
      for (const [key] of entries) {
        const copy = /^extraDatabase_([1-4])$/.exec(key)
        if (!copy) dirty.add(dbIndex)
        else if (+copy[1] !== dbIndex) dirty.add(+copy[1] as 1 | 2 | 3 | 4)
      }
      schedule()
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
