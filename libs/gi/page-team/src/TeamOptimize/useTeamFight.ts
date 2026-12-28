import type { FightEnemy } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  enemyFight,
  MOONGECKO_BOSS,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  EvaluationSettings,
  TeamOptEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  RunAttackState,
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { enemyHpStates } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptKqm } from '@genshin-optimizer/gi/db'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { startTransition, useEffect, useMemo, useRef } from 'react'
import {
  fightTeamOf,
  useCocoonEvaluations,
  useRotationApplications,
} from './fightTeam'

/**
 * How long the team takes to defeat its enemy: a Stygian Onslaught boss, its fight's mechanics
 * counted where they are known (with the written rotation's element applications); an enemy set by
 * hand, its HP ÷ the team's DPS. Without an enemy with HP: no fight.
 */
export function useTeamFight({
  teamId,
  members,
  enemy,
  dataEnemy,
  kqm,
  kqmBuilds,
  kqmOverrides,
  evaluation,
  settings,
  attacks,
  teamData,
  rotationTime,
}: {
  teamId: string
  members: TeamOptMember[]
  enemy: FightEnemy | undefined
  /** The enemy `teamData` was computed against */
  dataEnemy: Partial<Record<string, number>> | undefined
  kqm?: TeamOptKqm
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
  /** What those builds' damage is worked out with */
  kqmOverrides?: TeamDataOverrides
  /** The damage shown, and what it was found with */
  evaluation: TeamOptEvaluation | undefined
  settings: EvaluationSettings | undefined
  attacks: TeamOpt['attacks'] | undefined
  teamData: TeamData | undefined
  rotationTime: number
}) {
  // (one object while the enemy stays: the fight's evaluations are kept for the settings they ran with)
  const stygian = useMemo(() => enemy && appliedStygianPreset(enemy), [enemy])
  const applications = useRotationApplications(
    teamId,
    members,
    !!stygian || !!enemy?.enemyHp,
    kqm,
    kqmBuilds,
    kqmOverrides
  )
  // the Moongecko's Radiant Cocoon and Disentangled: the damage shown evaluated in them too
  const isEmpty = startsWithoutEnergy(enemy)
  const opening = isEmpty ? applications?.opening?.attacks : undefined
  const steady = isEmpty ? applications?.steady?.attacks : undefined
  const isMoongecko = stygian?.boss.id === MOONGECKO_BOSS
  const cocoon = useCocoonEvaluations(
    teamId,
    stygian || opening ? settings : undefined,
    { cocoon: isMoongecko, opening, steady }
  )
  const fight = useMemo(
    () =>
      enemy &&
      (stygian || enemy.enemyHp) &&
      // (the Moongecko's fight needs its cocoon evaluations: no estimate without them)
      (!isMoongecko || cocoon)
        ? fightTeamOf({
            members: members.map((m) => m.characterKey),
            evaluation,
            attacks: attacks ?? {},
            teamData,
            rotationTime,
            enemyOverride: enemy.enemyOverride,
            dataEnemy,
            applications,
            cocoon,
          })
        : undefined,
    [
      enemy,
      stygian,
      isMoongecko,
      cocoon,
      members,
      evaluation,
      attacks,
      teamData,
      rotationTime,
      dataEnemy,
      applications,
    ]
  )
  // The bonuses on the enemy's HP (Wolf's Gravestone under 30%, Brave Heart above 50%, Albedo,
  // Diluc, Eula, Ayato, Razor and Yanfei's) for the share of the fight they are on: every attack of
  // a run gets them. Without HP each member's own switch stays (KQM: off).
  const states = useMemo(
    () =>
      enemyHpStates(
        members.map((m) => m.characterKey),
        enemy && fight ? enemyFight(enemy, fight) : undefined
      ),
    [enemy, fight, members]
  )
  return { applications, fight, states }
}

/**
 * Hands the fight's `states` on to the evaluation the fight is made from: it settles in a step or
 * two (two states taking turns: the first kept)
 */
export function useSettledStates(
  states: RunAttackState[] | undefined,
  apply: (states: RunAttackState[] | undefined) => void
) {
  const history = useRef<string[]>([])
  useEffect(() => {
    const key = JSON.stringify(states ?? null)
    const seen = history.current
    if (key === seen[seen.length - 1] || key === seen[seen.length - 2]) return
    seen.push(key)
    if (seen.length > 4) seen.shift()
    startTransition(() => apply(states))
  }, [states, apply])
}
