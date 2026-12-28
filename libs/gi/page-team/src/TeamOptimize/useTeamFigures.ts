import type { RunAttackState } from '@genshin-optimizer/engine/team'
import {
  ENEMY_HP_CONDITIONS,
  teamOptMembers,
  WOLFS_GRAVESTONE,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { input } from '@genshin-optimizer/gi/wr'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { defaultRotationTime } from './format'
import { changedMembers, untimedRotation } from './rotationStore'
import { useCurrentEvaluation } from './useCurrentEvaluation'
import { useFollowed } from './useFollowed'
import { useSettledStates, useTeamFight } from './useTeamFight'
import {
  damageInputsKey,
  inventoryRequirementsKey,
  useTeamOpt,
} from './useTeamOpt'

/**
 * The saved rotation, played again first when Team optimize would on opening it (the members' gear
 * or constellations, its cadence or its enemy changed since): figures from it are then the ones
 * shown there. True while the saved one is not worth reading: played with other gear, or before a
 * rotation kept the buffs it times.
 */
function useRefreshedRotation(
  teamId: string,
  teamData: TeamData | undefined,
  wanted: boolean
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [teamOpt] = useTeamOpt(teamId)
  // (the attacks a play was tried for: those of one that can't be played are read as they are)
  const [tried, setTried] = useState<TeamOpt['attacks']>()
  useEffect(() => {
    if (!wanted) return undefined
    const id = setTimeout(
      () =>
        void import('./rotationReplay.js')
          .then(({ refreshSavedRotation }) =>
            refreshSavedRotation(database, teamId, { i18n, gender })
          )
          .finally(() => setTried(teamOpt.attacks)),
      0
    )
    return () => clearTimeout(id)
  }, [wanted, database, teamId, i18n, gender, teamOpt, teamData])
  return (
    wanted &&
    // (played since these were drawn: the new ones are drawn next)
    (database.teams.get(teamId)?.teamOpt?.attacks !== teamOpt.attacks ||
      changedMembers(database, teamId) ||
      (tried !== teamOpt.attacks && untimedRotation(database, teamId)))
  )
}

/**
 * How often each Burst is used, measured again in the background as Team optimize does while open
 * (`refreshAutomaticEnergy`): a change is played by `useRefreshedRotation`. `ready`: once there are
 * figures to show, which are not kept waiting for it
 */
function useMeasuredBursts(
  teamId: string,
  teamData: TeamData | undefined,
  ready: boolean
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const team = useTeam(teamId)
  useEffect(() => {
    if (!ready) return undefined
    let cancelled = false
    const id = setTimeout(
      () =>
        void import('./automaticEnergy.js').then(({ refreshAutomaticEnergy }) =>
          refreshAutomaticEnergy(
            database,
            teamId,
            { i18n, gender },
            () => cancelled
          )
        ),
      0
    )
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [ready, database, teamId, i18n, gender, team, teamData])
}

/** Whether a member has a bonus on the enemy's HP (Wolf's Gravestone, Brave Heart, Eula's C4 …) */
function readsEnemyHp(teamData: TeamData) {
  const owners = ENEMY_HP_CONDITIONS.filter((c) => c.character).map(
    (c) => c.path[0]
  )
  return Object.entries(teamData).some(
    ([characterKey, entry]) =>
      owners.includes(characterKey) ||
      entry?.target.get(input.weapon.key).value === WOLFS_GRAVESTONE.path[0] ||
      (entry?.target.get(input.artSet.BraveHeart).value ?? 0) >= 4
  )
}

/**
 * The rotation's damage with the builds the team has now, as Team optimize shows it, for the pages
 * beside it (`wanted` off: nothing is worked out)
 */
export function useTeamFigures(
  teamId: string,
  teamData: TeamData | undefined,
  wanted = true
) {
  const database = useDatabase()
  const team = useTeam(teamId)
  const [teamOpt] = useTeamOpt(teamId)
  const hasRotation = Object.values(teamOpt.attacks).some(
    (list) => !!list?.length
  )
  const enabled = wanted && hasRotation
  const replaying = useRefreshedRotation(teamId, teamData, enabled)
  const requirementsKey = useFollowed(
    useCallback(
      (onChange) => database.optConfigs.followAny(onChange),
      [database, teamId, enabled]
    ),
    () => (enabled ? inventoryRequirementsKey(database, teamId) : '')
  )
  const inputsKey = useFollowed(
    useCallback(
      (onChange) => {
        const off = [
          database.chars.followAny(onChange),
          database.buildTcs.followAny(onChange),
          database.teamChars.followAny(onChange),
          database.teams.follow(teamId, onChange),
        ]
        return () => {
          for (const f of off) f()
        }
      },
      [database, teamId, enabled]
    ),
    () => (enabled ? damageInputsKey(database, teamId) : '')
  )
  // (bonuses on the enemy's HP: for the share of the fight they are on)
  const [attackStates, setAttackStates] = useState<RunAttackState[]>()
  const [evaluation, settings, evaluationTime] = useCurrentEvaluation(
    teamId,
    teamOpt,
    // (not with the new gear and the old one's effects, for the moment it takes to play)
    enabled && !replaying ? teamData : undefined,
    requirementsKey,
    inputsKey,
    attackStates
  )
  useMeasuredBursts(teamId, teamData, enabled && !replaying && !!evaluation)
  const rotationTime = teamOpt.rotationTime ?? defaultRotationTime
  const evaluatedTime = evaluation
    ? (evaluationTime ?? defaultRotationTime)
    : rotationTime
  const members = useMemo(
    () => teamOptMembers(database, teamId),
    [database, teamId, team]
  )
  const counted = useMemo(
    () => enabled && !!teamData && readsEnemyHp(teamData),
    [enabled, teamData]
  )
  const { states } = useTeamFight({
    teamId,
    members,
    enemy: counted ? team : undefined,
    dataEnemy: team?.enemyOverride,
    evaluation,
    settings,
    attacks: teamOpt.attacks,
    teamData,
    rotationTime: evaluatedTime,
  })
  useSettledStates(states, setAttackStates)
  return {
    teamOpt,
    hasRotation,
    rotationTime,
    /** undefined: being worked out, or nothing wanted */
    evaluation: enabled ? evaluation : undefined,
    /** The length of the rotation `evaluation` is of (the one before, until this one is worked out) */
    evaluatedTime,
    /** What it was found with */
    settings: enabled ? settings : undefined,
    /** What a result found for the team has to have in common with it */
    requirementsKey,
    inputsKey,
    /** The rotation says when each buff is up (or is about to: an older save, once) */
    timed: hasRotation && (!!teamOpt.rotationBuffs || replaying),
    /** Worked out, but the rotation has no damage to show */
    failed: enabled && !!settings && !evaluation,
    attackStates,
  }
}
