import {
  syncEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  type BonusStats,
  keptTeamWeapons,
  type RunAttackState,
  simTeamOf,
  teamOptExtraBuffs,
  teamOptMembers,
  teamStatFilters,
  withAttackStates,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { teamOptResultGear } from './display'
import { evaluateTeamRotation } from './evaluate'
import {
  type TeamOptRunRotation,
  teamOptRotationForRun,
  warmStartGear,
} from './runRotation'
import { initStatus, type TeamOptStatus, teamOptSolver } from './runSolver'
import { optimizeTeam } from './solve'
import type {
  TeamOptEvaluation,
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
  TeamOptSolver,
} from './solveTypes'
import { TeamOptSettingsError } from './solveTypes'

export interface TeamOptRunJob {
  teamId: string
  gender: GenderKey
  teamOpt: TeamOpt
  rotation?: TeamOptRunRotation
  attackStates?: readonly RunAttackState[]
  rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
  maxWorkers: number
  lowImpact: boolean
  ranking?: boolean
  /** Evaluate the displayed builds at current settings without searching or ranking. */
  refreshFrom?: Pick<TeamOptResult, 'builds' | 'weapons' | 'optimized'>
  rankFrom?: Pick<TeamOptResult, 'builds' | 'weapons' | 'optimized'>
  /** Warm-start builds and weapons for a full optimization run (e.g. rotation confirmation) */
  warmStart?: Pick<TeamOptResult, 'builds' | 'weapons'>
  /** Skip provisional piece-taking in round 1 when warm-starting */
  skipProvisional?: boolean
}

export interface TeamOptRunUpdates {
  onResult: (result: TeamOptResult) => void
  onOptions: (characterKey: CharacterKey, options: TeamOptMemberOptions) => void
  onSetOptions?: (
    characterKey: CharacterKey,
    options: TeamOptMemberOptions
  ) => void
  onGearComparisons?: (comparisons: TeamOptGearComparison[]) => void
  /** The run is at another step (`TeamOptStatus.step`) */
  onStep?: () => void
}

/**
 * A replayed score (`scoreInventoryGear`: its damage as Recalculate gives it) with the run's own
 * verdict on the requirements: the run solved against the team's saved ER calculator, the replay
 * times its own, so a build the run found meeting them stays met
 */
export function withRunVerdict(
  replayed: TeamOptEvaluation,
  run: TeamOptEvaluation
): TeamOptEvaluation {
  const { shortfalls: _, ...scored } = replayed
  return {
    ...scored,
    unmet: run.unmet,
    ...(run.shortfalls && { shortfalls: run.shortfalls }),
  }
}

type ReplayJob = Pick<
  TeamOptRunJob,
  'teamId' | 'gender' | 'teamOpt' | 'rotation' | 'attackStates'
>

/**
 * `session` with each pick's figures as `runTeamOpt` publishes a result's: its gear's own replay
 * of the written rotation, with the session's verdict on the requirements. The session scores
 * builds on the run's play (shared by the candidates, its stat-driven effects from the builds
 * found), which differs from another build's replay by a factor of its own
 */
export function withReplayedPicks(
  database: ArtCharDatabase,
  job: ReplayJob,
  session: TeamOptSession
): TeamOptSession {
  if (!job.rotation) return session
  const replayed = (view: TeamOptPickView): TeamOptPickView => {
    const { selected } = scoreInventoryGear(database, job, view)
    return {
      ...view,
      after: withRunVerdict(selected.evaluation, view.after),
      attacks: selected.attacks,
      rotationTime: selected.rotationTime,
      pace: selected.played?.pace,
      fieldTime: selected.played?.fieldTime,
    }
  }
  return {
    ...session,
    async pick(picks, characterKey, { onFigures, isCancelled } = {}) {
      let shown: TeamOptPickView | undefined
      const found = await session.pick(picks, characterKey, {
        isCancelled,
        onFigures: (view) => {
          if (isCancelled?.()) return
          shown = replayed(view)
          onFigures?.(shown)
        },
      })
      return (
        found && { ...(shown ?? replayed(found)), rankings: found.rankings }
      )
    },
  }
}

/**
 * A result's team to try other equipment on, scored as the run that found it scores gear: on the
 * run's play, every candidate's buff windows in it, not on the result's replay (only its own
 * gear's windows: a weapon or set it does not wear would count as its toggle says for the whole
 * rotation). Each pick's figures are replayed (`withReplayedPicks`).
 */
export async function teamOptResultSession(
  database: ArtCharDatabase,
  {
    teamId,
    gender,
    teamOpt,
    rankingBonusStats,
  }: Pick<TeamOptRunJob, 'teamId' | 'gender' | 'teamOpt' | 'rankingBonusStats'>,
  result: TeamOptResult,
  solve: TeamOptSolver
): Promise<TeamOptSession | undefined> {
  const { writtenRotation: rotation, attackStates } = result
  const replay = teamOptRotationForRun(database, {
    teamId,
    gender,
    teamOpt,
    rotation,
    from: result,
  })
  const attacks = replay?.base.attacks ?? result.attacks
  let made: TeamOptSession | undefined
  await optimizeTeam({
    database,
    teamId,
    gender,
    teamOpt: attacks ? { ...teamOpt, attacks } : teamOpt,
    solve,
    maxRounds: 0,
    from: result,
    attackStates,
    rotationForWeapons: replay?.forWeapons,
    rotationKey: replay?.key,
    rankingBonusStats,
    onSession: (s) => {
      made = s
    },
  })
  return (
    made &&
    withReplayedPicks(
      database,
      { teamId, gender, teamOpt, rotation, attackStates },
      made
    )
  )
}

function scoreInventoryGear(
  database: ArtCharDatabase,
  { teamId, gender, teamOpt, rotation, attackStates }: ReplayJob,
  from: Pick<TeamOptResult, 'builds' | 'weapons'>
) {
  for (const build of Object.values(from.builds))
    for (const [slotKey, id] of Object.entries(build ?? {}))
      if (id && database.arts.get(id)?.slotKey !== slotKey)
        throw new TeamOptSettingsError(
          'An artifact in these builds is missing from your inventory.'
        )
  for (const id of Object.values(from.weapons))
    if (id && !database.weapons.get(id))
      throw new TeamOptSettingsError(
        'A weapon in these builds is missing from your inventory.'
      )

  const members = teamOptMembers(database, teamId)
  const keys = members.map((member) => member.characterKey)
  const own = simTeamOf(members, database)
  const gear = teamOptResultGear(database, teamId, from)
  const simGear = { ...own.gear }
  for (const { characterKey: ck, isTc } of members) {
    if (isTc) continue
    const sets: Record<string, number> = {}
    for (const { setKey } of gear.arts[ck] ?? [])
      sets[setKey] = (sets[setKey] ?? 0) + 1
    const weapon = gear.weapons[ck]
    simGear[ck] = { weapon: weapon?.key, refinement: weapon?.refinement, sets }
  }

  const { bonusStats, ownBonusStats } = teamOptExtraBuffs(teamOpt, keys)
  const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
  const automatic =
    teamOpt.energySource === 'calculator' && teamOpt.energyCalculator
  const replay =
    rotation &&
    writtenTeamReplay({
      database,
      teamId,
      gender,
      teamOpt,
      members,
      ...rotation,
      includeEnergy: !!automatic,
    })
  const filters = Object.fromEntries(
    members.map(({ characterKey, teamChar, isTc }) => [
      characterKey,
      isTc
        ? {}
        : (database.optConfigs.get(teamChar.optConfigId)?.statFilters ?? {}),
    ])
  )
  const keptWeapons = keptTeamWeapons(database, members)
  const equippedWeapons = () =>
    Object.fromEntries(
      members.flatMap((member) => {
        if (member.isTc) return []
        const weapon = database.weapons.get(member.weaponId)
        return weapon ? [[member.characterKey, weapon]] : []
      })
    )
  const evaluate = (
    equipped: typeof simGear,
    weapons: typeof gear.weapons,
    arts: typeof gear.arts
  ) => {
    const played = replay?.({
      gear: equipped,
      overrides: {
        arts,
        weapons,
        bonusStats,
        ownBonusStats,
        mainStatAssumptionLevel,
      },
    })
    const attacks = withAttackStates(
      played?.attacks ?? teamOpt.attacks,
      attackStates
    )
    const rotationTime = played?.rotationTime ?? teamOpt.rotationTime
    const synced =
      automatic &&
      syncEnergyCalculator(
        keys,
        automatic,
        played?.energyRotationTime ?? rotationTime ?? automatic.rotationTime,
        teamOpt.onField ?? keys[0],
        own.constellations
      )
    const energyCalculator =
      synced && played?.energy
        ? withRotationEnergy(synced, keys, played.energy)
        : synced
    const settings = energyCalculator
      ? { ...teamOpt, energyCalculator }
      : teamOpt
    const evaluation = evaluateTeamRotation(database, teamId, gender, {
      attacks,
      arts,
      weapons,
      bonusStats,
      ownBonusStats,
      mainStatAssumptionLevel,
      onField: teamOpt.onField,
      statFilters: teamStatFilters(
        filters,
        { ...keptWeapons, ...weapons },
        settings
      ),
    })
    if (!evaluation) throw new Error('The team could not be computed.')
    return { evaluation, attacks, rotationTime, energyCalculator, played }
  }
  return {
    selected: evaluate(simGear, gear.weapons, gear.arts),
    equipped: () => evaluate(own.gear, equippedWeapons(), {}),
  }
}

/** Score the chosen equipment against the current talents, buffs, enemy and rotation. */
export function recalculateTeamOpt(
  database: ArtCharDatabase,
  job: TeamOptRunJob,
  from: NonNullable<TeamOptRunJob['refreshFrom']>
): TeamOptResult {
  const { rotation, attackStates } = job
  const scores = scoreInventoryGear(database, job, from)
  const selected = scores.selected
  const equipped = scores.equipped()
  return {
    ...from,
    before: equipped.evaluation,
    after: selected.evaluation,
    rounds: 0,
    attacks: selected.attacks,
    rotationTime: selected.rotationTime,
    pace: selected.played?.pace,
    ...(selected.played?.fieldTime && {
      fieldTime: selected.played.fieldTime,
    }),
    beforeRotationTime: equipped.rotationTime,
    refreshedEnergyCalculator: selected.energyCalculator || undefined,
    ...(attackStates?.length && { attackStates: [...attackStates] }),
    ...(selected.played && { writtenRotation: rotation }),
  }
}

/** Run and rank from the same inventory snapshot and rotation. */
export async function runTeamOpt(
  database: ArtCharDatabase,
  job: TeamOptRunJob,
  status: TeamOptStatus,
  {
    onResult,
    onOptions,
    onSetOptions,
    onGearComparisons,
    onStep,
  }: TeamOptRunUpdates,
  isCancelled?: () => boolean,
  onSolver: (stop: (() => void) | undefined) => void = () => {},
  /** Solves for a member's artifacts; default: the device's workers or GPU (`teamOptSolver`) */
  solve?: TeamOptSolver
) {
  if (job.refreshFrom) {
    onResult(recalculateTeamOpt(database, job, job.refreshFrom))
    return
  }
  const {
    teamId,
    gender,
    teamOpt,
    attackStates,
    rankingBonusStats,
    maxWorkers,
    lowImpact,
  } = job
  const rotation = teamOptRotationForRun(database, {
    ...job,
    from: job.rankFrom ?? job.warmStart,
  })
  const attacks = rotation?.base.attacks
  let lastPaint = performance.now()
  const result = await optimizeTeam({
    database,
    teamId,
    gender,
    teamOpt: attacks ? { ...teamOpt, attacks } : teamOpt,
    maxRounds: job.rankFrom ? 0 : undefined,
    from: job.rankFrom ?? job.warmStart,
    skipProvisional: job.skipProvisional,
    skipRankings: job.ranking === false,
    rotationForWeapons: rotation?.forWeapons,
    rotationKey: rotation?.key,
    attackStates,
    rankingBonusStats,
    solve:
      solve ??
      teamOptSolver(status, maxWorkers, onSolver, {
        responsive: true,
        lowImpact,
      }),
    isCancelled,
    onStep: async (step) => {
      // (the counters are the step's own: it starts with none of the last search's)
      Object.assign(status, initStatus(), { step })
      onStep?.()
      // Let the progress line paint between steps when the run falls back to the page.
      if (
        typeof document === 'undefined' ||
        performance.now() - lastPaint < 100
      )
        return
      await nextPaint()
      lastPaint = performance.now()
    },
    onResult: (result) => {
      if (!rotation) return onResult(result)
      // Candidate set windows can split hits even in Full. Only publish the actual builds' replays.
      const scores = scoreInventoryGear(database, job, result)
      const { selected } = scores
      const reference = job.rankFrom
        ? selected
        : job.warmStart
          ? scoreInventoryGear(
              database,
              job,
              warmStartGear(database, job.teamId, job.warmStart)
            ).selected
          : scores.equipped()
      onResult({
        ...result,
        before: withRunVerdict(reference.evaluation, result.before),
        beforeRotationTime: reference.rotationTime,
        after: withRunVerdict(selected.evaluation, result.after),
        attacks: selected.attacks,
        rotationTime: selected.rotationTime,
        pace: selected.played?.pace,
        fieldTime: selected.played?.fieldTime,
        writtenRotation: job.rotation,
        refreshedEnergyCalculator: selected.energyCalculator || undefined,
      })
    },
    onOptions,
    onSetOptions,
    onGearComparisons,
  })
  if (!result) throw new Error('The team could not be computed.')
}
