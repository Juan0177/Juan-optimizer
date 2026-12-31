import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { teamRunKey } from './runScope'

/** What a team's tab shows while it is open, for what the team's header exports and shares */
export function shownOnTab<T>() {
  const onTab = new Map<string, T>()
  return {
    get: (database: ArtCharDatabase, teamId: string) =>
      onTab.get(teamRunKey(database, teamId)),
    /** Gives back what ends it */
    show: (database: ArtCharDatabase, teamId: string, shown: T) => {
      const key = teamRunKey(database, teamId)
      onTab.set(key, shown)
      return () => {
        if (onTab.get(key) === shown) onTab.delete(key)
      }
    },
  }
}
