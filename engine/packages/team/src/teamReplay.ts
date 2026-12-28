import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  isSacrificialWeapon,
  rotationWaits,
  WornGear,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { KqmPlayed, KqmReplayInput } from './kqmPlayed'
import type { TeamOptMember } from './members'
import { rotationPace } from './rotationPace'
import { tabStartsWithoutEnergy } from './teamEnemy'
import { writtenEnergy } from './writtenEnergy'
import { simulateWrittenWithPlay } from './writtenPlay'
import { simTeamOf, simulateWritten, teamBurstEvery } from './writtenRotation'

/**
 * Team optimize's own play of a written rotation with given builds, as "Use this rotation" plays
 * it: the members' own constellations and switches, the pace it keeps (or the first rotations
 * chosen), the builds' weapons, sets and stats. Its attacks per rotation (members the simulation
 * has no kit for keep the attacks entered), its time and its Energy as played.
 */
export function writtenTeamReplay({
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
  includeEnergy = true,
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
  includeEnergy?: boolean
}):
  | ((
      input: Pick<
        KqmReplayInput,
        | 'gear'
        | 'overrides'
        | 'calculate'
        | 'onPlay'
        | 'recordMeters'
        | 'burstEvery'
        | 'samples'
        | 'wantsEnergy'
        | 'critContexts'
      > & {
        constellations?: Partial<Record<CharacterKey, number>>
      }
    ) => KqmPlayed & { energy?: RotationEnergy })
  | undefined {
  if (!text.trim()) return undefined
  const own = simTeamOf(members, database)
  const savedBurstEvery = teamBurstEvery(teamOpt)
  return ({
    gear,
    overrides,
    calculate,
    constellations,
    onPlay,
    recordMeters = !!onPlay,
    burstEvery = savedBurstEvery,
    samples,
    wantsEnergy,
    critContexts,
  }) => {
    const teamConstellations = constellations
      ? { ...own.constellations, ...constellations }
      : own.constellations
    const worn = WornGear.of(gear)
    const playArgs = {
      text,
      opener,
      timing,
      frameData,
      team: { ...own, constellations: teamConstellations, gear },
      worn,
      names,
      members,
      database,
      teamId,
      gender,
      openerWarning: (w: string) => w,
      calculation: overrides,
      calculate,
      burstEvery,
      recordMeters,
      samples,
      critContexts,
    }
    const whole: ReturnType<typeof simulateWrittenWithPlay> = includeEnergy
      ? simulateWrittenWithPlay(playArgs)
      : { played: simulateWritten(playArgs) }
    const { played } = whole
    if (!played?.sim || !played.attacks)
      throw new Error(
        'The written rotation has no actions to play. Check the rotation text.'
      )
    warnings?.push(...played.rotation.warnings, ...played.sim.warnings)
    const sim = played.counted?.sim ?? played.sim
    const rotations = played.counted?.rotations ?? 1
    onPlay?.(sim, rotations)
    // Keep only current team members' attacks (drops stale ex-members carried from imported teams).
    const attacks: TeamOpt['attacks'] = {}
    for (const k of own.members)
      attacks[k] = sim.unsupported.includes(k)
        ? (teamOpt.attacks[k] ?? [])
        : (played.attacks[k] ?? [])
    const stalls = rotationWaits(sim, rotations).filter((s) => s.seconds >= 0.3)
    const exactTime = sim.frames / 60 / rotations
    const field = fieldFrames(sim, own.members)
    const pace = rotationPace(sim, rotations, own.members)
    const result = {
      attacks,
      rotationTime: Math.round(exactTime * 10) / 10,
      exactTime,
      ...(pace && { pace }),
      stalls,
      samples: sim.samples
        ? 1 / sim.samples.reduce((sum, s) => sum + s.probability ** 2, 0)
        : 1,
      fieldTime: Object.fromEntries(
        own.members.map((k) => [k, (field.get(k) ?? 0) / 60 / rotations])
      ),
      gearAnswers: worn.answers,
    }
    if (!includeEnergy || (wantsEnergy && !wantsEnergy(result))) return result
    const energyPlay = own.members.some((key) =>
      isSacrificialWeapon(gear[key]?.weapon)
    )
      ? simulateWrittenWithPlay({
          ...playArgs,
          sacrificial: false,
          timelineOnly: true,
        })
      : undefined
    const energySim =
      energyPlay?.played?.counted?.sim ?? energyPlay?.played?.sim
    return {
      ...result,
      energy: writtenEnergy(
        energySim ?? sim,
        rotations,
        playArgs,
        played.fromStart === undefined,
        tabStartsWithoutEnergy(database, teamId),
        (energyPlay ?? whole).play,
        (energyPlay ?? whole).opening
      ),
      ...(energySim && {
        energyRotationTime:
          Math.round((energySim.frames / 60 / rotations) * 10) / 10,
      }),
    }
  }
}

export type TeamReplayDocument = Pick<
  Parameters<typeof writtenTeamReplay>[0],
  'names' | 'text' | 'opener' | 'timing' | 'frameData'
>
