import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import { attackBuffs, WornGear } from '@genshin-optimizer/engine/sim'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { TeamDataOverrides } from './data'
import {
  energyPlaysApart,
  KQM_SAMPLES,
  type KqmPlayed,
  type KqmReplayInput,
  kqmPlayParts,
  kqmPlayTimes,
} from './kqmPlayed'
import type { TeamOptMember } from './members'
import { rotationCalculation, StatReadsKept } from './rotationCalculation'
import { rotationPace } from './rotationPace'
import {
  tabEnemyFreezeImmune,
  tabEnemyInnateAura,
  tabStartsWithoutEnergy,
} from './teamEnemy'
import { writtenEnergy } from './writtenEnergy'
import { simulateWrittenWithPlay } from './writtenPlay'
import type { WrittenOptions } from './writtenRotation'
import { kqmBurstEvery, simTeamOf } from './writtenRotation'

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
    part,
    samples = KQM_SAMPLES,
    wantsEnergy,
    critContexts,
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
      samples,
      recordMeters,
      critContexts,
    }
    // (written but nothing to play: an error, not the attacks Team optimize played)
    const playWritten = (args: typeof playArgs & Partial<WrittenOptions>) => {
      const { played, play, opening, tracked } = simulateWrittenWithPlay(args)
      if (!played?.sim || !played.attacks)
        throw new Error(
          'The written rotation has no actions to play. Check the rotation text.'
        )
      return {
        played,
        play,
        opening,
        counted: played.fromStart ?? played.countedRotations ?? KQM_COUNTED,
        /** What was asked of the builds so far */
        asked: () => ({
          gearAnswers: worn.answers,
          ...(tracked && {
            readsStats: true,
            statsRead: calculate.inputs?.(),
          }),
        }),
      }
    }
    type Played = ReturnType<typeof playWritten>
    // (the ER calculator's inputs as this rotation plays them)
    const energyOf = ({ played, play, opening, counted }: Played) =>
      writtenEnergy(
        played.sim!,
        counted,
        playArgs,
        played.fromStart === undefined,
        zeroEnergy,
        play,
        opening
      )
    const playEnergy = () => {
      const own = playWritten({
        ...playArgs,
        sacrificial: false,
        timelineOnly: true,
      })
      const seconds = own.played.sim!.frames / 60 / own.counted
      return {
        energy: energyOf(own),
        energyRotationTime: Math.round(seconds * 10) / 10,
        ...own.asked(),
      }
    }
    if (part === 'energy') return { attacks: {}, ...playEnergy() }
    // (half of a random kit's samples, where another worker plays the others)
    const halved =
      !!part &&
      kqmPlayParts({ constellations, gear, samples }, keys).includes('again')
    const whole = playWritten({
      ...playArgs,
      ...(halved && { batch: part === 'again' ? 1 : 0 }),
    })
    const { played, play, counted } = whole
    warnings?.push(...played.rotation.warnings, ...played.sim.warnings)
    // (per rotation: the hits and time of the 2 counted, averaged, each of them `loops` written
    // rotations, or of those counted from the start; members the simulation has no kit for keep
    // the attacks entered for them)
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
    const pace = rotationPace(played.sim, counted, keys)
    const result = {
      attacks,
      ...kqmPlayTimes(played.sim, counted, keys),
      ...(pace && { pace }),
    }
    if (wantsEnergy && !wantsEnergy(result))
      return { ...result, ...whole.asked() }
    const { start, frames, swaps, actions, stalls, stallSpans, resetsCame } =
      played.sim
    return {
      ...result,
      ...(halved && {
        half: {
          buffs: attackBuffs(played.sim, played.own, played.explicitGear),
          rotations: counted,
          sim: {
            start,
            frames,
            swaps,
            actions,
            stalls,
            stallSpans,
            resetsCame,
          },
        },
      }),
      ...(play || !energyPlaysApart(gear)
        ? { energy: energyOf(whole), ...whole.asked() }
        : part
          ? whole.asked()
          : playEnergy()),
    }
  }
}
