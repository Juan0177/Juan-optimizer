import { onDemand } from '@genshin-optimizer/common/react-util'
import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import { hasTeamAttacks, pagesRotation } from '@genshin-optimizer/engine/team'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { useEffect, useMemo, useReducer } from 'react'
import { useTranslation } from 'react-i18next'
import type { Database } from './rotationStore'
import { membersPrint } from './rotationStore'

const loadAssumedRotation = onDemand(() => import('./assumedRotation.js'))

/** Where the rotation assumed for a team without one is from */
export type AssumedFrom = 'kqm' | 'standard'

interface Assumed {
  /** What it was played with */
  print: string
  /** undefined: none can be played */
  from: AssumedFrom | undefined
}
const assumed = new WeakMap<Database, Map<string, Assumed>>()

/** The one assumed for a team now (only the last few teams' are kept: `assumeRotation`) */
function assumedOf(database: Database, teamId: string) {
  const known = assumed.get(database)?.get(teamId)
  return !known?.from || hasTeamAttacks(pagesRotation(database, teamId))
    ? known
    : undefined
}

/** Where a team's assumed rotation is from (undefined: it has its own, or none can be played) */
export const assumedFrom = (database: Database, teamId: string) =>
  hasTeamAttacks(database.teams.get(teamId)?.teamOpt)
    ? undefined
    : assumedOf(database, teamId)?.from

/**
 * For a team without a rotation: has one played for it (its KQM rotation, else a standard one),
 * so that its members' figures count the buffs their hits would have. `now` for a member's pages,
 * `idle` ahead of them on the team's; true while a member's figures have none to go by yet.
 */
export function useAssumedRotation(
  teamId: string,
  teamData: TeamData | undefined,
  when: 'now' | 'idle' | 'never'
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const team = useTeam(teamId)
  const [, played] = useReducer((n: number) => n + 1, 0)
  const print = useMemo(() => {
    if (when === 'never' || !team || hasTeamAttacks(team.teamOpt))
      return undefined
    if (!team.loadoutData.some((datum) => datum)) return undefined
    const { Text, Opener, Timing, UseAttacks } =
      team.rotationDocuments?.kqm ?? {}
    return JSON.stringify([
      membersPrint(database, teamId),
      [Text, Opener, Timing, UseAttacks],
      [team.innateAura, team.freezeImmune, team.fightSettings?.startHp],
      startsWithoutEnergy(team),
      gender,
    ])
    // (a member's gear is in the team's data)
  }, [when, team, teamData, database, teamId, gender])
  const known = assumedOf(database, teamId)
  const due = print !== undefined && known?.print !== print
  useEffect(() => {
    if (!due) return undefined
    let cancelled = false
    const start = async () => {
      const from = await loadAssumedRotation()
        .then(({ playAssumedRotation }) =>
          playAssumedRotation(
            database,
            teamId,
            { i18n, gender },
            () => cancelled
          )
        )
        .catch(() => undefined)
      if (cancelled) return
      let kept = assumed.get(database)
      if (!kept) assumed.set(database, (kept = new Map()))
      kept.set(teamId, { print, from })
      played()
    }
    if (when === 'idle' && typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(() => void start(), { timeout: 1500 })
      return () => {
        cancelled = true
        cancelIdleCallback(id)
      }
    }
    const id = setTimeout(() => void start())
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [due, print, when, database, teamId, i18n, gender])
  return print !== undefined && !known
}
