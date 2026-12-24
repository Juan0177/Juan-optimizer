import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useSyncExternalStore } from 'react'

/** How many saved builds each artifact is in, counted once for all who ask */
class BuildCounts {
  private counts: Map<string, number> | undefined
  private listeners = new Set<() => void>()
  constructor(private database: ArtCharDatabase) {
    database.builds.followAny(() => {
      this.counts = undefined
      for (const listener of this.listeners) listener()
    })
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  of(artifactId: string) {
    if (!this.counts) {
      this.counts = new Map()
      for (const { artifactIds } of this.database.builds.values)
        for (const id of Object.values(artifactIds))
          if (id) this.counts.set(id, (this.counts.get(id) ?? 0) + 1)
    }
    return this.counts.get(artifactId) ?? 0
  }
}

const stores = new WeakMap<ArtCharDatabase, BuildCounts>()
function countsOf(database: ArtCharDatabase) {
  let store = stores.get(database)
  if (!store) stores.set(database, (store = new BuildCounts(database)))
  return store
}

/** How many saved builds an artifact is in */
export function useBuildsWith(artifactId: string) {
  const store = countsOf(useDatabase())
  return useSyncExternalStore(store.subscribe, () => store.of(artifactId))
}
