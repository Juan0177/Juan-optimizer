import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  hasRotation,
  saveCurrentDps,
  teamDps,
  teamMemberKeys,
} from '@genshin-optimizer/gi/ui'
import { useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

const lacksDps = (database: ArtCharDatabase, teamId: string) =>
  hasRotation(database, teamId) &&
  teamDps(
    database,
    teamId,
    teamMemberKeys(database, database.teams.get(teamId)?.loadoutData ?? [])
  ).current === undefined

/**
 * Brings the teams' DPS with their current builds up to date (none saved, or a team's builds,
 * rotation or enemy changed since), one after the other in the background, while `wanted`. `found` changes with each, `settled` once all are done (the list is
 * put in order again then, not under the pointer with each team).
 */
export function useCurrentDps(teamIds: readonly string[], wanted: boolean) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [found, setFound] = useState(0)
  const [settled, setSettled] = useState(0)
  const [working, setWorking] = useState(false)
  // (a layout effect: it stops while the page is kept out of sight, and starts with it in sight)
  useLayoutEffect(() => {
    if (!wanted) return undefined
    let cancelled = false
    const run = async () => {
      const { currentDamage, currentDpsKey } = await import(
        '@genshin-optimizer/gi/page-team/currentDps'
      )
      let any = false
      for (const teamId of teamIds) {
        // (between two teams the page answers first)
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (cancelled) return
        if (!hasRotation(database, teamId)) continue
        const key = currentDpsKey(database, teamId)
        if (
          !lacksDps(database, teamId) &&
          database.teamOptResults.getCurrent(teamId)?.key === key
        )
          continue
        try {
          const damage = await currentDamage(
            database,
            teamId,
            { i18n, gender },
            () => cancelled
          )
          if (cancelled) return
          saveCurrentDps(database, teamId, key, damage)
          any = true
          setFound((n) => n + 1)
        } catch (error) {
          // (left as it was: worked out again once the team is opened)
          console.error(error)
        }
      }
      if (cancelled) return
      setWorking(false)
      if (any) setSettled((n) => n + 1)
    }
    const start = setTimeout(() => {
      setWorking(teamIds.some((id) => lacksDps(database, id)))
      void run().catch((error) => {
        console.error(error)
        if (!cancelled) setWorking(false)
      })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(start)
    }
  }, [database, gender, i18n, teamIds, wanted])
  return { found, settled, working: wanted && working }
}
