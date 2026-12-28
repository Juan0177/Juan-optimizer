import type {
  EvaluationSettings,
  TeamOptEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  previewEvaluation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { saveCurrentDps } from '@genshin-optimizer/gi/ui'
import { startTransition, useEffect, useMemo, useRef, useState } from 'react'
import { currentDpsKey } from './currentDps'

/** The rotation's damage with the members' current builds, recomputed shortly after a change */
export function useCurrentEvaluation(
  teamId: string,
  teamOpt: TeamOpt,
  teamData: TeamData | undefined,
  requirementsKey: string,
  inputsKey: string,
  /** States every attack gets, as a run sets them (Wolf's Gravestone's uptime) */
  attackStates?: readonly RunAttackState[]
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [current, setCurrent] = useState<{
    evaluation: TeamOptEvaluation | undefined
    settings: EvaluationSettings
    rotationTime: number | undefined
  }>()
  // (evaluated again only when what it reads changes: not for a weapon ticked in Weapons)
  const latestTeamOpt = useRef(teamOpt)
  latestTeamOpt.current = teamOpt
  const enabled = !!teamData
  const readKey = useMemo(
    () =>
      enabled &&
      JSON.stringify([
        teamOpt.attacks,
        teamOpt.assumeMaxMain,
        teamOpt.onField,
        teamOpt.bonusStats,
        teamOpt.extraBuffsOff,
        teamOpt.rotationTime,
        teamOpt.energySource,
        teamOpt.energyCalculator,
        teamOpt.weaponEnergy,
        requirementsKey,
        inputsKey,
      ]),
    [enabled, teamOpt, requirementsKey, inputsKey]
  )
  useEffect(() => {
    if (!teamData) return undefined
    const teamOpt = latestTeamOpt.current
    let cancelled = false
    const timer = setTimeout(() => {
      const settings = teamOptCurrentSettings(
        database,
        teamId,
        teamOpt,
        attackStates
      )
      const key = currentDpsKey(database, teamId)
      // (settings saved since these were drawn get a figure of their own next: this isn't theirs)
      const areSaved =
        database.teams.get(teamId)?.teamOpt?.attacks === teamOpt.attacks
      void previewEvaluation(
        database,
        teamId,
        gender,
        settings,
        () => cancelled
      )
        .then(
          (evaluation) => {
            // (kept for the Teams page)
            if (!cancelled && areSaved)
              saveCurrentDps(
                database,
                teamId,
                key,
                evaluation && {
                  total: evaluation.total,
                  rotationTime: teamOpt.rotationTime,
                  states: attackStates && [...attackStates],
                }
              )
            return evaluation
          },
          () => undefined
        )
        .then((evaluation) => {
          if (cancelled) return
          const next = {
            evaluation,
            settings,
            rotationTime: teamOpt.rotationTime,
          }
          // (the same figures again draw nothing)
          startTransition(() =>
            setCurrent((last) =>
              last && JSON.stringify(last) === JSON.stringify(next)
                ? last
                : next
            )
          )
        })
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [database, teamId, gender, readKey, teamData, attackStates])
  // (and the settings it was found with: the Moongecko's cocoon evaluates the same; the length of
  // the rotation it is of: another one is worked out a moment after its length is known)
  return [
    current?.evaluation,
    current?.settings,
    current?.rotationTime,
  ] as const
}
