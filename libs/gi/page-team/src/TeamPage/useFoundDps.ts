import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { sameRunEnemy } from '@genshin-optimizer/gi/ui'
import { useMemo } from 'react'
import {
  runInputsChanged,
  runSettingsChanged,
} from '../TeamOptimize/runCurrent'
import { useRunGear } from '../TeamOptimize/runGear'
import { runAsPlaced, teamRoster } from '../TeamOptimize/runScope'

/** The least a result adds to be told */
const LEAST = 0.0005

/**
 * The DPS of Team optimize's last result while the team, at `dps`, does not wear it: found for the
 * members, rotation, enemy and gear there are now
 */
export function useFoundDps(
  teamId: string,
  {
    teamOpt,
    requirementsKey,
    inputsKey,
  }: { teamOpt: TeamOpt; requirementsKey: string; inputsKey: string },
  dps: number | undefined
) {
  const database = useDatabase()
  const team = useTeam(teamId)
  const found = useMemo(() => {
    const summary = dps ? database.teamOptResults.getSummary(teamId) : undefined
    if (!dps || !team || !summary?.rotationTime) return undefined
    const best = summary.total / summary.rotationTime
    if (best < dps * (1 + LEAST)) return undefined
    const roster = teamRoster(database, teamId)
    const saved = database.teamOptResults.getRun(teamId)
    const run = saved && runAsPlaced(saved, roster)
    const current =
      !!run?.gearKey &&
      run.roster === roster &&
      run.requirementsKey === requirementsKey &&
      (!run.enemy || sameRunEnemy(run.enemy, team)) &&
      !runInputsChanged(database, teamId, run, inputsKey) &&
      !runSettingsChanged(database, teamId, run, teamOpt) &&
      // (one set by hand: a written rotation's follows from the gear)
      (!!run.rotationKey || run.teamOpt.rotationTime === teamOpt.rotationTime)
    return current
      ? {
          dps: best,
          gearKey: run.gearKey,
          result: run.result as unknown as TeamOptResult,
        }
      : undefined
  }, [database, teamId, team, teamOpt, requirementsKey, inputsKey, dps])
  const { gearChanged } = useRunGear(database, teamId, found)
  return gearChanged ? undefined : found?.dps
}
