import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { type BonusStats, teamOptBonusStats, teamOptMembers } from './data'
import { teamOptResultGear } from './display'
import { syncEnergyCalculator, withRotationEnergy } from './energyCalc'
import { type RunAttackState, withAttackStates } from './lowHpUptime'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from './rotation'
import { isSacrificialWeapon } from './rotation'
import { rotationWeaponKey } from './rotation/gearEffects'
import { rotationCalculation } from './rotationCalculation'
import { writtenTeamReplay } from './rotationSearchTeam'
import { type TeamOptStatus, teamOptSolver } from './runSolver'
import {
  evaluateTeamRotation,
  optimizeTeam,
  type TeamOptGearComparison,
  type TeamOptMemberOptions,
  type TeamOptResult,
  teamOptRunGear,
} from './solve'
import { teamStatFilters } from './weapons'
import { simTeamOf } from './writtenRotation'

const ROTATION_CALCULATION_CACHE_CHARS = 4_000_000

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
}

export function teamOptRotationForRun(
  database: ArtCharDatabase,
  {
    teamId,
    gender,
    teamOpt,
    rotation,
  }: Pick<TeamOptRunJob, 'teamId' | 'gender' | 'teamOpt' | 'rotation'>
) {
  if (!rotation) return undefined
  try {
    const members = teamOptMembers(database, teamId)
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
    // These replays use the same saved builds. Keep stat reads keyed by their exact
    // buff state and active member across candidate timelines.
    let calculate = rotationCalculation(database, teamId, gender)
    const play = (equipped: typeof gear) => {
      if (calculate.kept() > ROTATION_CALCULATION_CACHE_CHARS)
        calculate = rotationCalculation(database, teamId, gender)
      return replay({ gear: equipped, overrides: {}, calculate })
    }
    const base = play(gear)
    const wearers = members
      .map((m) => m.characterKey)
      .filter(
        (key) =>
          isSacrificialWeapon(gear[key]?.weapon) ||
          gear[key]?.candidates?.weapons?.some(isSacrificialWeapon)
      )
    if (!teamOpt.optimizeWeapons || !wearers.length) return { base }
    const cache = new Map<string, typeof base>()
    const signature = (weapons: typeof gear) =>
      JSON.stringify(wearers.map((key) => rotationWeaponKey(weapons[key])))
    cache.set(signature(gear), base)
    return {
      base,
      key: JSON.stringify([rotation, gear]),
      forWeapons(weapons: Partial<Record<CharacterKey, ICachedWeapon>>) {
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
        const key = signature(next)
        const found = cache.get(key)
        if (found) {
          cache.delete(key)
          cache.set(key, found)
          return found
        }
        try {
          const played = play(next)
          cache.set(key, played)
          if (cache.size > 32) cache.delete(cache.keys().next().value!)
          return played
        } catch {
          return undefined
        }
      },
    }
  } catch {
    // Match the rotation writer: if the saved rotation cannot play, use its saved attacks.
    return undefined
  }
}

/** Score the chosen equipment against the current talents, buffs, enemy and rotation. */
export function recalculateTeamOpt(
  database: ArtCharDatabase,
  { teamId, gender, teamOpt, rotation, attackStates }: TeamOptRunJob,
  from: NonNullable<TeamOptRunJob['refreshFrom']>
): TeamOptResult {
  for (const build of Object.values(from.builds))
    for (const id of Object.values(build ?? {}))
      if (id && !database.arts.get(id))
        throw new Error(
          'An artifact in these builds is missing from your inventory.'
        )
  for (const id of Object.values(from.weapons))
    if (id && !database.weapons.get(id))
      throw new Error(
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

  const bonusStats = teamOptBonusStats(teamOpt, keys)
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
  const equippedWeapons = Object.fromEntries(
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
      overrides: { arts, weapons, bonusStats, mainStatAssumptionLevel },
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
      mainStatAssumptionLevel,
      onField: teamOpt.onField,
      statFilters: teamStatFilters(filters, weapons, settings),
    })
    if (!evaluation) throw new Error('The team could not be computed.')
    return { evaluation, attacks, rotationTime, energyCalculator, played }
  }
  const selected = evaluate(simGear, gear.weapons, gear.arts)
  const equipped = evaluate(own.gear, equippedWeapons, {})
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
  { onResult, onOptions, onSetOptions, onGearComparisons }: TeamOptRunUpdates,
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
  const rotation = teamOptRotationForRun(database, job)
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
    parallelWeaponSolves: lowImpact ? 1 : 3,
    solve: teamOptSolver(status, maxWorkers, onSolver, {
      responsive: true,
      lowImpact,
    }),
    isCancelled,
    onStep: async (step) => {
      status.step = step
      // Let the progress line paint between steps when the run falls back to the page.
      if (
        typeof document === 'undefined' ||
        performance.now() - lastPaint < 100
      )
        return
      await nextPaint()
      lastPaint = performance.now()
    },
    onResult: (result) =>
      onResult(
        attacks
          ? {
              ...result,
              attacks: result.attacks ?? attacks,
              rotationTime: result.rotationTime ?? rotation?.base.rotationTime,
              fieldTime: result.fieldTime ?? rotation?.base.fieldTime,
              writtenRotation: job.rotation,
            }
          : result
      ),
    onOptions,
    onSetOptions,
    onGearComparisons,
  })
  if (!result) throw new Error('The team could not be computed.')
}
