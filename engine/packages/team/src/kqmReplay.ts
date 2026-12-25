import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import { rotationWaits, WornGear } from '@genshin-optimizer/engine/sim'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { TeamDataOverrides } from './data'
import type { TeamOptMember } from './members'
import { rotationCalculation, StatReadsKept } from './rotationCalculation'
import {
  tabEnemyFreezeImmune,
  tabEnemyInnateAura,
  tabStartsWithoutEnergy,
} from './teamEnemy'
import { writtenEnergy } from './writtenEnergy'
import type { KqmPlayed, KqmReplayInput } from './writtenRotation'
import {
  kqmBurstEvery,
  simTeamOf,
  simulateWrittenWithPlay,
} from './writtenRotation'

/** Rotations played for KQM builds, and the last ones counted (the steady pace, past the start) */
export const KQM_REPEATS = 4
export const KQM_COUNTED = 2

/** The characters of the stat reads' keys kept between the plays, at most */
const STAT_READS_KEPT = 4_000_000

/**
 * KQM theorycrafting's own play of the written rotation (`KqmRunArgs.replay`), apart from Team
 * optimize's (which plays it with the members' own constellations and gear): at the KQM
 * constellations, with the KQM builds' weapons and sets and their stats, 4 rotations in a row with
 * the last 2 averaged. Past the start, an action that is not ready again in time makes every
 * rotation wait (the second rotation alone can still have it from the start), and two in a row
 * even out a cooldown about a rotation long (one rotation can be a lucky one). Its time is the
 * rotation's time. Nothing written: undefined (the attacks entered are used as they are). The
 * rotation's saved settings (opener, timing, frame data) are given: a worker plays it too.
 */
export function writtenKqmReplay({
  database,
  teamId,
  members,
  gender,
  names,
  teamOpt,
  text,
  opener,
  timing,
  frameData,
  warnings,
}: {
  database: ArtCharDatabase
  teamId: string
  members: TeamOptMember[]
  gender: GenderKey
  names: RotationMember[]
  teamOpt: TeamOpt
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
  /** Where each play adds its parser's and simulation's warnings */
  warnings?: string[]
}):
  | ((input: KqmReplayInput) => KqmPlayed & { energy?: RotationEnergy })
  | undefined {
  if (!text.trim()) return undefined
  const common = {
    text,
    opener,
    timing,
    frameData,
    names,
    members,
    database,
    teamId,
    gender,
    openerWarning: (w: string) => w,
  }
  const keys = members.map((m) => m.characterKey)
  const elements = simTeamOf(members, database).elements
  const savedBurstEvery = kqmBurstEvery(teamOpt.kqm)
  // (the run's own enemy, as its settings have it)
  const freezeImmune = tabEnemyFreezeImmune(database, teamId, true, teamOpt)
  const innateAura = tabEnemyInnateAura(database, teamId, true, teamOpt) ?? null
  const zeroEnergy = tabStartsWithoutEnergy(database, teamId, true, teamOpt)
  let reads = new StatReadsKept()
  let readsFor = ''
  /** The builds' stats, with what the plays before read of them that is still so */
  const calculationOf = (overrides: TeamDataOverrides) => {
    const { arts: _arts, weapons: _weapons, ...others } = overrides
    const key = JSON.stringify(others)
    if (key !== readsFor || reads.kept > STAT_READS_KEPT)
      reads = new StatReadsKept()
    readsFor = key
    return rotationCalculation(database, teamId, gender, overrides, reads)
  }
  return ({
    constellations,
    gear,
    overrides,
    calculate = calculationOf(overrides),
    onPlay,
    recordMeters = !!onPlay,
    burstEvery = savedBurstEvery,
    samples = 8,
  }) => {
    const worn = WornGear.of(gear)
    const playArgs = {
      ...common,
      team: { members: keys, constellations, elements, gear },
      worn,
      calculation: overrides,
      calculate,
      buildConditionals: overrides,
      repeats: KQM_REPEATS,
      keep: 'last2' as const,
      burstEvery,
      freezeImmune,
      innateAura,
      zeroEnergy,
      // (builds are compared over the same samples: few tell them apart)
      samples,
      recordMeters,
    }
    const { played, play, tracked } = simulateWrittenWithPlay(playArgs)
    // (written but nothing to play: an error, not the attacks Team optimize played)
    if (!played?.sim || !played.attacks)
      throw new Error(
        'The written rotation has no actions to play. Check the rotation text.'
      )
    warnings?.push(...played.rotation.warnings, ...played.sim.warnings)
    // (per rotation: the hits and time of the 2 counted, averaged, each of them `loops` written
    // rotations, or of those counted from the start; members the simulation has no kit for keep
    // the attacks entered for them)
    const counted = played.fromStart ?? played.countedRotations ?? KQM_COUNTED
    onPlay?.(played.sim, counted)
    // Keep only current team members' attacks (drops stale ex-members carried from imported teams).
    const attacks: TeamOpt['attacks'] = {}
    for (const k of keys)
      attacks[k] = played.sim.unsupported.includes(k)
        ? (teamOpt.attacks[k] ?? [])
        : (played.attacks[k] ?? []).map((a) => ({
            ...a,
            hits: a.hits / counted,
          }))
    const stalls = rotationWaits(played.sim, counted).filter(
      (s) => s.seconds >= 0.3
    )
    const energyPlay =
      !play && keys.some((key) => worn.sacrificial(key))
        ? simulateWrittenWithPlay({
            ...playArgs,
            sacrificial: false,
            timelineOnly: true,
          })
        : { played, play }
    const energySim = energyPlay.played?.sim ?? played.sim
    const exactTime = played.sim.frames / 60 / counted
    const field = fieldFrames(played.sim, keys)
    return {
      attacks,
      rotationTime: Math.round(exactTime * 10) / 10,
      exactTime,
      stalls,
      fieldTime: Object.fromEntries(
        keys.map((k) => [k, (field.get(k) ?? 0) / 60 / counted])
      ),
      // (the ER calculator's inputs as this rotation plays them)
      energy: writtenEnergy(
        energySim,
        counted,
        playArgs,
        played.fromStart === undefined,
        zeroEnergy,
        energyPlay.play
      ),
      ...(energySim !== played.sim && {
        energyRotationTime:
          Math.round((energySim.frames / 60 / counted) * 10) / 10,
      }),
      gearAnswers: worn.answers,
      ...(tracked && { readsStats: true, statsRead: calculate.inputs?.() }),
    }
  }
}
