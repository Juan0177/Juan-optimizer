import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useEffect, useRef } from 'react'

/** How long the page may take to settle on what it opened with */
const LATEST = 3_000

const asked = new WeakMap<ArtCharDatabase, Set<string>>()

/** A team's result is worked out by itself when its Team optimize tab is open next, once */
export function calculateOnOpen(database: ArtCharDatabase, teamId: string) {
  const teams = asked.get(database) ?? new Set<string>()
  asked.set(database, teams.add(teamId))
}

export function useCalculateOnOpen(
  teamId: string,
  {
    isIdle,
    can,
    isSettled,
    start,
  }: {
    /** No result yet, and none on its way */
    isIdle: boolean
    can: boolean
    /** Whether what the page worked out by itself is what it has now */
    isSettled: () => boolean
    start: () => void
  }
) {
  const database = useDatabase()
  const latest = useRef(start)
  latest.current = start
  const isAsked = !!asked.get(database)?.has(teamId)
  const wait = isAsked && isIdle && can ? (isSettled() ? 0 : LATEST) : undefined
  useEffect(() => {
    if (!isIdle) asked.get(database)?.delete(teamId)
  }, [isIdle, database, teamId])
  useEffect(() => {
    if (wait === undefined) return undefined
    const timer = setTimeout(() => latest.current(), wait)
    return () => clearTimeout(timer)
  }, [wait, database, teamId])
}
