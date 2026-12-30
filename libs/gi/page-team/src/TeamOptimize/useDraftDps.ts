import type {
  RunAttackState,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import { useTeam } from '@genshin-optimizer/gi/db-ui'
import { startTransition, useEffect, useMemo, useState } from 'react'
import type { DraftPlayArgs, RotationDps, ShownKqmRun } from './draftPlay'
import { kqmDraftDps, teamDraftDps } from './draftPlay'

/** The tab's own rotation's DPS, as the tab shows it */
export interface TabDps extends RotationDps {
  /** The states its attacks got from the fight (Wolf's Gravestone's uptime) */
  states?: readonly RunAttackState[]
  /** The KQM tab's: the result shown */
  kqmRun?: ShownKqmRun
}

/**
 * What the written rotation deals: as Team optimize shows it once it is used, or with the builds of
 * the KQM result shown (none before one). While another play is worked out, what the one before
 * dealt (`isPending`).
 */
export function useDraftDps({
  play,
  isKqm,
  result,
  isEnabled,
  states,
  kqmRun,
}: {
  play: DraftPlayArgs
  isKqm: boolean
  /** The play of it, once there is one */
  result: WrittenRotation | undefined
  isEnabled: boolean
} & Pick<TabDps, 'states' | 'kqmRun'>): {
  dps?: RotationDps
  isPending: boolean
} {
  const teamOpt = useTeam(play.teamId)?.teamOpt
  // (not for every other setting it keeps, the ER calculator's among them)
  const settings = JSON.stringify([
    teamOpt?.assumeMaxMain,
    teamOpt?.onField,
    teamOpt?.bonusStats,
    teamOpt?.extraBuffsOff,
  ])
  const work = useMemo(() => {
    if (!isEnabled || !result?.sim) return undefined
    if (isKqm)
      return (
        kqmRun &&
        ((isCancelled: () => boolean) => kqmDraftDps(play, kqmRun, isCancelled))
      )
    return (isCancelled: () => boolean) =>
      teamDraftDps(play, result, states, isCancelled)
  }, [isEnabled, result, isKqm, kqmRun, play, states, settings])
  const [known, setKnown] = useState<{ of: typeof work; dps?: RotationDps }>()
  useEffect(() => {
    if (!work) return undefined
    let cancelled = false
    void work(() => cancelled)
      .catch(() => undefined)
      .then((dps) => {
        if (!cancelled) startTransition(() => setKnown({ of: work, dps }))
      })
    return () => {
      cancelled = true
    }
  }, [work])
  return { dps: known?.dps, isPending: !work || known?.of !== work }
}
