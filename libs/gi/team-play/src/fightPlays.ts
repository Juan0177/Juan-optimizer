import type { FightEstimate } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  enemyFight,
  MOONGECKO_BOSS,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type {
  EvaluationSettings,
  TeamOptEvaluation,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { firstRotations } from '@genshin-optimizer/engine/sim'
import type {
  BonusStats,
  FightApplications,
  PlayedAttacks,
  RunAttackState,
  WrittenOptions,
} from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  applicationsOf,
  cycleOf,
  ENEMY_HP_CONDITIONS,
  enemyHpStates,
  getTeamDataWith,
  playedHits,
  simulateWrittenAsync,
  teamOptMembers,
  WOLFS_GRAVESTONE,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'
import type { MemberData } from './attackElement'
import type { CocoonEvaluations } from './fightTeam'
import {
  COCOON_BONUS,
  DISENTANGLED_BONUS,
  fightTeamOf,
  RES_PROBE,
} from './fightTeam'

/** A written rotation and who plays it with what */
export type FightPlay = Omit<WrittenOptions, 'openerWarning' | 'samples'>

/**
 * The written rotation, played for a fight: the gauge units it applies per second, by element (its
 * hits that apply their element through their ICD, as the reactions count them), its Electro hits
 * by kind, its first rotation from no energy. Undefined: it cannot be played, or it was cancelled.
 */
export async function fightApplications(
  play: FightPlay,
  {
    isCancelled = () => false,
    pause,
  }: {
    isCancelled?: () => boolean
    /** Lets a page go on in the middle of it */
    pause?: () => Promise<void>
  } = {}
): Promise<FightApplications | undefined> {
  const options = {
    ...play,
    openerWarning: (warning: string) => warning,
    // (applications only: a few samples are enough)
    samples: 4,
  }
  const sim = (await simulateWrittenAsync(options, isCancelled))?.sim
  if (!sim || sim.frames <= 0) return undefined
  const base: FightApplications = {
    ...applicationsOf(sim.hits, sim.frames, sim.start, sim),
    played: {
      seconds: sim.frames / 60,
      hits: playedHits(sim.hits, sim.start, sim.frames),
    },
  }
  await pause?.()
  if (isCancelled()) return undefined
  const timing = { ...play.timing, rotations: 0 }
  const opening = await simulateWrittenAsync(
    { ...options, timing, repeats: 1, keep: 'all', startingEmpty: 'first' },
    isCancelled
  )
  const isFromStart = firstRotations(play.timing) !== undefined
  const steady =
    isFromStart && !isCancelled()
      ? await simulateWrittenAsync({ ...options, timing }, isCancelled)
      : undefined
  if (isCancelled()) return undefined
  const span = opening?.sim && opening.sim.start + opening.sim.frames
  const empty =
    opening?.sim &&
    span &&
    cycleOf(opening.sim.hits, span, 0, opening.sim, true)
  return {
    ...base,
    ...(empty && { firstCycle: { ...base.firstCycle, empty } }),
    ...(opening?.attacks &&
      span &&
      span > 0 && {
        opening: {
          attacks: opening.attacks,
          seconds: span / 60,
          hits: playedHits(opening.sim?.hits ?? [], 0, span),
        },
      }),
    ...(steady?.sim &&
      steady.sim.frames > 0 && {
        steady: {
          attacks: steady.attacks,
          seconds: writtenSeconds(steady) ?? steady.sim.frames / 60,
          hits: playedHits(
            steady.sim.hits,
            steady.sim.start,
            steady.sim.frames
          ),
        },
      }),
  }
}

/**
 * The rotation's damage with the Moongecko's Radiant Cocoon on every member, and with Disentangled:
 * the evaluation the damage shown comes from (`settings`), their stats added to each member's. In
 * steps, each a whole team's formulas: `value` has it all after the last one.
 */
export function cocoonEvaluations(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: EvaluationSettings,
  {
    cocoon = true,
    opening,
    steady,
  }: {
    /** The Moongecko's cocoon and Disentangled too (another boss: the opening only) */
    cocoon?: boolean
    /** The first rotation from no energy: its attacks */
    opening?: PlayedAttacks['attacks']
    /** …and those of the rotations after it (`FightApplications.steady`) */
    steady?: PlayedAttacks['attacks']
  } = {}
): { value: CocoonEvaluations; steps: (() => void)[] } {
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  // (every RES `RES_PROBE` lower than the enemy's: the evaluation's own, else the team's)
  const shiftedEnemy = () => {
    const enemy =
      (settings as { enemy?: Partial<Record<string, number>> }).enemy ??
      database.teams.get(teamId)?.enemyOverride ??
      {}
    return Object.fromEntries(
      allElementWithPhyKeys.map((e) => {
        const v = enemy[`${e}_enemyRes_`] ?? 10
        return [
          `${e}_enemyRes_`,
          v === Number.MAX_VALUE ? v : v - RES_PROBE * 100,
        ]
      })
    )
  }
  const withBonus = (
    bonus?: BonusStats,
    attacks: EvaluationSettings['attacks'] = settings.attacks,
    enemyOverride?: Partial<Record<string, number>>
  ) =>
    evaluateTeamRotation(database, teamId, gender, {
      ...settings,
      attacks,
      ...(enemyOverride ? { enemyOverride } : {}),
      bonusStats: Object.fromEntries(
        members.map((ck) => [
          ck,
          addBonusStats(settings.bonusStats?.[ck], bonus),
        ])
      ),
    })
  const value: CocoonEvaluations = {}
  return {
    value,
    steps: [
      () => {
        value.base = withBonus()
      },
      ...(cocoon
        ? [
            () => {
              value.cocooned = withBonus(COCOON_BONUS)
            },
            () => {
              value.disentangled = withBonus(DISENTANGLED_BONUS)
            },
          ]
        : []),
      ...(opening
        ? [
            () => {
              value.opening = withBonus(undefined, opening)
            },
          ]
        : []),
      ...(opening && steady
        ? [
            () => {
              value.steady = withBonus(undefined, steady)
            },
          ]
        : []),
      () => {
        value.shifted = withBonus(undefined, undefined, shiftedEnemy())
      },
    ],
  }
}

/** Whether a member has a bonus on the enemy's HP (Wolf's Gravestone, Brave Heart, Eula's C4 …) */
export function readsEnemyHp(teamData: MemberData) {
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
 * Whether these states are new to an evaluation made from the ones `seen` before: it settles in a
 * step or two, and of two that take turns the last stays. Remembers them.
 */
export function isNewState(
  states: RunAttackState[] | undefined,
  seen: string[]
) {
  const key = JSON.stringify(states ?? null)
  if (key === seen[seen.length - 1] || key === seen[seen.length - 2])
    return false
  seen.push(key)
  if (seen.length > 4) seen.shift()
  return true
}

/** States a bonus on the enemy's HP is worked out in, at most */
const MOST_ROUNDS = 6

/** A team against an enemy with HP */
export interface TeamFight {
  /** The rotation's damage, the bonuses on the enemy's HP on for their share of the fight */
  evaluation: TeamOptEvaluation
  states?: RunAttackState[]
  estimate?: FightEstimate
}

/**
 * How long a team takes to defeat its enemy with the builds it has on, as its page works it out.
 * Undefined: the enemy has no HP, or the rotation no damage.
 */
export async function teamFight({
  play,
  teamOpt,
}: {
  play: FightPlay
  /** With the attacks and the time of the rotation as it was played */
  teamOpt: TeamOpt
}): Promise<TeamFight | undefined> {
  const { database, teamId, gender } = play
  const enemy = database.teams.get(teamId)
  const stygian = enemy && appliedStygianPreset(enemy)
  if (!enemy || !(stygian || enemy.enemyHp)) return undefined
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const applications = await fightApplications(play)
  const isEmpty = startsWithoutEnergy(enemy)
  const opening = isEmpty ? applications?.opening?.attacks : undefined
  const steady = isEmpty ? applications?.steady?.attacks : undefined
  const sheets = getTeamDataWith(database, teamId, {})
  const teamData: MemberData | undefined =
    sheets && uiDataForTeam(sheets, gender, members[0]!)
  const isCounted = !!teamData && readsEnemyHp(teamData)
  const seen: string[] = []
  const fought = (states?: RunAttackState[]): TeamFight | undefined => {
    const settings = teamOptCurrentSettings(database, teamId, teamOpt, states)
    const evaluation = evaluateTeamRotation(database, teamId, gender, settings)
    if (!evaluation) return undefined
    const cocoon =
      stygian || opening
        ? cocoonEvaluations(database, teamId, gender, settings, {
            cocoon: stygian?.boss.id === MOONGECKO_BOSS,
            opening,
            steady,
          })
        : undefined
    for (const step of cocoon?.steps ?? []) step()
    const team = fightTeamOf({
      members,
      evaluation,
      attacks: teamOpt.attacks,
      teamData,
      rotationTime: teamOpt.rotationTime,
      enemyOverride: enemy.enemyOverride,
      applications,
      cocoon: cocoon?.value,
    })
    const estimate = team && enemyFight(enemy, team)
    return { evaluation, states, estimate }
  }
  let fight = fought()
  for (let round = 1; isCounted && fight && round < MOST_ROUNDS; round++) {
    const next = enemyHpStates(members, fight.estimate)
    if (!isNewState(next, seen)) break
    fight = fought(next)
  }
  return fight
}
