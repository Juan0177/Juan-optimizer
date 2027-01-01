import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useEffect, useRef } from 'react'
import type { SharedTab } from '../share/ownTeam'

/** How long the page may take to settle on what it opened with, and how often to look */
const LATEST = 3_000
const LOOK = 50

const asked = new WeakMap<ArtCharDatabase, Set<string>>()
const askedAs = (teamId: string, tab: SharedTab) => `${tab}:${teamId}`

/** A team's result is worked out by itself when this tab of it is open next, once */
export function calculateOnOpen(
  database: ArtCharDatabase,
  teamId: string,
  tab: SharedTab = 'optimize'
) {
  const tabs = asked.get(database) ?? new Set<string>()
  asked.set(database, tabs.add(askedAs(teamId, tab)))
}

export function useCalculateOnOpen(
  teamId: string,
  {
    tab = 'optimize',
    isIdle,
    can,
    isSettled,
    start,
  }: {
    tab?: SharedTab
    /** No result yet, and none on its way */
    isIdle: boolean
    can: boolean
    /** Whether what the page worked out by itself is what it has now */
    isSettled: () => boolean
    start: () => void
  }
) {
  const database = useDatabase()
  const latest = useRef({ isSettled, start })
  latest.current = { isSettled, start }
  const key = askedAs(teamId, tab)
  const isWanted = !!asked.get(database)?.has(key) && isIdle && can
  useEffect(() => {
    if (!isIdle) asked.get(database)?.delete(key)
  }, [isIdle, database, key])
  useEffect(() => {
    if (!isWanted) return undefined
    const end = performance.now() + LATEST
    const look = () => {
      const { isSettled, start } = latest.current
      if (isSettled() || performance.now() > end) start()
      else timer = setTimeout(look, LOOK)
    }
    let timer = setTimeout(look, 0)
    return () => clearTimeout(timer)
  }, [isWanted, database, key])
}
