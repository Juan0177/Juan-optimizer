import { sameData } from '@genshin-optimizer/common/util'
import {
  syncEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  needsRotationCalculation,
  playsAs,
} from '@genshin-optimizer/engine/sim'
import {
  type ArtifactAmounts,
  artifactData,
  type BonusStats,
  hasAmounts,
  type RunAttackState,
  rotationCalculation,
  StatReadsKept,
  simTeamOf,
  tabStartHp,
  teamOptExtraBuffs,
  teamOptMembers,
  teamStatFilters,
  withAttackStates,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import {
  allArtifactSlotKeys,
  type CharacterKey,
  type GenderKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { teamOptResultGear } from './display'
import { evaluateTeamRotation } from './evaluate'
import { initStatus, type TeamOptStatus, teamOptSolver } from './runSolver'
import { optimizeTeam } from './solve'
import type {
  TeamOptBuilds,
  TeamOptEvaluation,
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
  TeamOptSolver,
} from './solveTypes'
import { TeamOptSettingsError } from './solveTypes'
import { type TeamGearContext, teamOptRunGear } from './teamState'

const ROTATION_CALCULATION_CACHE_CHARS = 4_000_000
/** Plays kept (a few MB each), and for each the last builds that gave it */
const PLAYS_KEPT = 32
const INPUTS_KEPT = 8

export interface TeamOptRunRotation {
  names: RotationMember[]
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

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

export function teamOptRotationForRun(
  database: ArtCharDatabase,
  {
    teamId,
    gender,
    teamOpt,
    rotation,
    from,
  }: Pick<TeamOptRunJob, 'teamId' | 'gender' | 'teamOpt' | 'rotation'> & {
    /** The builds the run starts from (a warm start's, a ranked result's): its first play's */
    from?: Pick<TeamOptResult, 'builds' | 'weapons'>
  }
) {
  if (!rotation) return undefined
  try {
    const members = teamOptMembers(database, teamId)
    const keys = members.map((m) => m.characterKey)
    const replay = writtenTeamReplay({
      database,
      teamId,
      members,
      gender,
      teamOpt,
      ...rotation,
      includeEnergy: false,
    })
    if (!replay) return undefined
    const gear = teamOptRunGear(
      database,
      teamId,
      teamOpt,
      simTeamOf(members, database).gear
    )
    const startHp = tabStartHp(database, teamId)
    const extraBuffs = teamOptExtraBuffs(teamOpt, keys)
    const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
    /**
     * The stats a play reads (HP drains and heals, CRIT for Energy...) as `scoreInventoryGear`'s
     * replay reads them: with these builds and their weapons, and the extra buffs (a candidate
     * weapon's play reads them with the builds' weapon too: a set of stats per weapon would be a
     * play per weapon). `key`: what the pieces and weapons are, so a run can keep its problems.
     */
    const statsOf = (builds: Pick<TeamOptResult, 'builds' | 'weapons'>) => {
      const found = teamOptResultGear(database, teamId, builds)
      const weapons = keys.map((k) => {
        const weapon = found.weapons[k]
        return (
          weapon &&
          `${weapon.key}:${weapon.level}:${weapon.ascension}:${weapon.refinement}`
        )
      })
      return {
        weapons,
        key: JSON.stringify([
          weapons,
          keys.map((k) =>
            found.arts[k]
              ?.map(
                (a) =>
                  `${a.setKey}:${a.slotKey}:${a.rarity}:${a.level}:${a.mainStatKey}:${a.substats.map((x) => `${x.key}=${x.accurateValue}`)}`
              )
              .sort()
          ),
        ]),
        overrides: { ...found, ...extraBuffs, mainStatAssumptionLevel },
      }
    }
    // (stat reads by what they depend on, kept across the plays of every set of builds)
    let reads = new StatReadsKept()
    const play = (
      equipped: typeof gear,
      stats?: ReturnType<typeof statsOf>
    ) => {
      if (reads.kept > ROTATION_CALCULATION_CACHE_CHARS)
        reads = new StatReadsKept()
      const calculate = rotationCalculation(
        database,
        teamId,
        gender,
        stats?.overrides,
        reads
      )
      return {
        calculate,
        played: replay({
          gear: equipped,
          overrides: stats?.overrides ?? {},
          calculate,
        }),
      }
    }
    /** The members whose weapon the run may change */
    const wearers = teamOpt.optimizeWeapons
      ? keys.filter((key) => gear[key]?.candidates?.weapons?.length)
      : []
    // (a play that reads the team's stats is one per set of builds: the run plays it again with
    // the builds each round starts from, `TeamGearContext`)
    const readsStats = (equipped: typeof gear) =>
      needsRotationCalculation(keys, equipped, startHp)
    const fromStats = statsOf(
      warmStartGear(database, teamId, from ?? { builds: {}, weapons: {} })
    )
    /** What is played for these weapons with `context`'s stats (else the starting builds') */
    const variant = (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => {
      const next = { ...gear }
      for (const key of wearers) {
        const weapon = weapons[key]
        if (!weapon) continue
        next[key] = {
          ...next[key],
          weapon: weapon.key,
          refinement: weapon.refinement,
        }
      }
      const stats = !readsStats(next)
        ? undefined
        : context
          ? statsOf({ builds: context.builds, weapons: context.weaponIds })
          : fromStats
      const worn = wearers.map((key) => [
        next[key]?.weapon,
        next[key]?.refinement,
      ])
      return {
        next,
        /** The weapons that may differ from another variant's */
        held: JSON.stringify(worn),
        stats,
        /** The weapons it reads the stats with */
        weapons: JSON.stringify(stats?.weapons),
        key: JSON.stringify([worn, stats?.key]),
      }
    }
    interface Play {
      /** The key it was first played for: any other play is another key's */
      id: string
      weapons: string
      played: ReturnType<typeof replay>
      /** Whether it is the play of these weapons too, by `held` */
      plays: Map<string, boolean>
      /** What it read of the builds it was played with: others with the same play the same */
      inputs: (ArtifactAmounts | undefined)[]
    }
    const first = variant({})
    const { played: base, calculate } = play(gear, first.stats)
    if (!wearers.length && !first.stats) return { base }
    // A stat-aware kit can play without ever reading the builds.
    const fixedPlay = !wearers.length && !calculate.kept()
    // The plays kept, the last used at the end, and the ones found for each key
    const plays: Play[] = [
      {
        id: first.key,
        weapons: first.weapons,
        played: base,
        plays: new Map(),
        inputs: [calculate.inputs()],
      },
    ]
    const found = new Map([[first.key, plays[0]]])
    const use = (key: string, play: Play) => {
      found.set(key, play)
      const at = plays.indexOf(play)
      if (at >= 0) plays.splice(at, 1)
      plays.push(play)
      if (plays.length > PLAYS_KEPT) {
        const dropped = plays.shift()
        for (const [k, p] of found) if (p === dropped) found.delete(k)
      }
      return play
    }
    const playsFor = (
      { played: { gearAnswers }, plays }: Play,
      { held, next }: ReturnType<typeof variant>
    ) => {
      let same = plays.get(held)
      if (same === undefined) {
        same = !!gearAnswers && playsAs(gearAnswers, next)
        plays.set(held, same)
      }
      return same
    }
    /** A play already made for it: this one, or one that read nothing these builds change */
    const madeFor = (wanted: ReturnType<typeof variant>) => {
      const { key, weapons, stats } = wanted
      const known = found.get(key)
      if (known) return use(key, known)
      const worn =
        stats && artifactData(stats.overrides.arts, mainStatAssumptionLevel)
      const made = plays.find(
        (p) =>
          p.weapons === weapons &&
          playsFor(p, wanted) &&
          (!worn ||
            p.inputs.some((amounts) => amounts && hasAmounts(worn, amounts)))
      )
      return made && use(key, made)
    }
    const forWeapons = (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => {
      if (fixedPlay) return base
      const wanted = variant(weapons, context)
      const made = madeFor(wanted)
      if (made) return made.played
      try {
        const { played, calculate } = play(wanted.next, wanted.stats)
        // (other builds often play the same all the same: Max HP counts for a drain's amount only)
        const same = plays.find(
          (p) => p.weapons === wanted.weapons && sameData(p.played, played)
        )
        const inputs = calculate.inputs()
        if (same) same.inputs = [...same.inputs.slice(1 - INPUTS_KEPT), inputs]
        return use(
          wanted.key,
          same ?? {
            id: wanted.key,
            weapons: wanted.weapons,
            played,
            plays: new Map(),
            inputs: [inputs],
          }
        ).played
      } catch {
        return undefined
      }
    }
    return {
      base,
      key: JSON.stringify([rotation, gear, wearers]),
      forWeapons: Object.assign(forWeapons, {
        playKey: (
          weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
          context?: TeamGearContext
        ) => {
          if (fixedPlay) return ''
          const wanted = variant(weapons, context)
          return madeFor(wanted)?.id ?? wanted.key
        },
      }),
    }
  } catch {
    // Match the rotation writer: if the saved rotation cannot play, use its saved attacks.
    return undefined
  }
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

/**
 * A warm start's gear as the run's "before" counts it (`createTeamSetup`'s `worn`): each member's
 * own build and weapon, the warm start's in their place where it has them, without the artifacts
 * and weapons no longer in the inventory
 */
export function warmStartGear(
  database: ArtCharDatabase,
  teamId: string,
  from: Pick<TeamOptResult, 'builds' | 'weapons'>
): Pick<TeamOptResult, 'builds' | 'weapons'> {
  const builds: TeamOptBuilds = {}
  const weapons: TeamOptResult['weapons'] = {}
  const claimed = new Set<string>()
  const there = (id: string | undefined) =>
    id && database.arts.get(id) ? id : undefined
  for (const member of teamOptMembers(database, teamId)) {
    if (member.isTc) continue
    const ck = member.characterKey
    const own = Object.fromEntries(
      allArtifactSlotKeys.map((slotKey) => {
        const id = there(member.artifactIds[slotKey])
        if (!id || claimed.has(id)) return [slotKey, undefined]
        claimed.add(id)
        return [slotKey, id]
      })
    ) as NonNullable<TeamOptBuilds[CharacterKey]>
    const started = from.builds[ck]
    builds[ck] = started
      ? (Object.fromEntries(
          allArtifactSlotKeys.map((slotKey) => [
            slotKey,
            there(started[slotKey]),
          ])
        ) as NonNullable<TeamOptBuilds[CharacterKey]>)
      : own
    const weapon = [from.weapons[ck], member.weaponId].find(
      (id) => id && database.weapons.get(id)
    )
    if (weapon) weapons[ck] = weapon
  }
  return { builds, weapons }
}

function scoreInventoryGear(
  database: ArtCharDatabase,
  { teamId, gender, teamOpt, rotation, attackStates }: ReplayJob,
  from: Pick<TeamOptResult, 'builds' | 'weapons'>
) {
  for (const build of Object.values(from.builds))
    for (const id of Object.values(build ?? {}))
      if (id && !database.arts.get(id))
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
      statFilters: teamStatFilters(filters, weapons, settings),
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
  onSolver: (stop: (() => void) | undefined) => void = () => {}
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
    solve: teamOptSolver(status, maxWorkers, onSolver, {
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
