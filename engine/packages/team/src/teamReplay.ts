import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { TeamOptMember } from './members'
import { teamOptMembers } from './members'
import { tabStartsWithoutEnergy } from './teamEnemy'
import type { KqmPlayed, KqmReplayInput, SimTeam } from './writtenRotation'
import {
  simTeamOf,
  simulateWritten,
  teamBurstEvery,
  writtenEnergy,
} from './writtenRotation'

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
      input: Pick<KqmReplayInput, 'gear' | 'overrides' | 'calculate'> & {
        constellations?: Partial<Record<CharacterKey, number>>
      }
    ) => KqmPlayed & { energy?: RotationEnergy })
  | undefined {
  if (!text.trim()) return undefined
  const own = simTeamOf(members, database)
  return ({ gear, overrides, calculate, constellations }) => {
    const teamConstellations = constellations
      ? { ...own.constellations, ...constellations }
      : own.constellations
    const playArgs = {
      text,
      opener,
      timing,
      frameData,
      team: { ...own, constellations: teamConstellations, gear },
      names,
      members,
      database,
      teamId,
      gender,
      openerWarning: (w: string) => w,
      calculation: overrides,
      calculate,
      burstEvery: teamBurstEvery(teamOpt),
    }
    const played = simulateWritten(playArgs)
    if (!played?.sim || !played.attacks)
      throw new Error(
        'The written rotation has no actions to play. Check the rotation text.'
      )
    warnings?.push(...played.rotation.warnings, ...played.sim.warnings)
    const sim = played.counted?.sim ?? played.sim
    const rotations = played.counted?.rotations ?? 1
    const attacks = { ...teamOpt.attacks }
    for (const k of own.members)
      if (!sim.unsupported.includes(k)) attacks[k] = played.attacks[k] ?? []
    const stalls = Object.entries(sim.stalls ?? {})
      .map(([label, frames]) => ({ label, seconds: frames / 60 / rotations }))
      .filter((s) => s.seconds >= 0.3)
      .sort((a, b) => b.seconds - a.seconds)
    const energyPlay =
      includeEnergy &&
      own.members.some((key) => isSacrificialWeapon(gear[key]?.weapon))
        ? simulateWritten({
            ...playArgs,
            sacrificial: false,
            timelineOnly: true,
          })
        : undefined
    const energySim = energyPlay?.counted?.sim ?? energyPlay?.sim
    const exactTime = sim.frames / 60 / rotations
    const field = fieldFrames(sim, own.members)
    return {
      attacks,
      rotationTime: Math.round(exactTime * 10) / 10,
      exactTime,
      stalls,
      fieldTime: Object.fromEntries(
        own.members.map((k) => [k, (field.get(k) ?? 0) / 60 / rotations])
      ),
      ...(includeEnergy && {
        energy: writtenEnergy(
          energySim ?? sim,
          rotations,
          playArgs,
          played.fromStart === undefined,
          tabStartsWithoutEnergy(database, teamId)
        ),
        ...(energySim && {
          energyRotationTime:
            Math.round((energySim.frames / 60 / rotations) * 10) / 10,
        }),
      }),
    }
  }
}

export type TeamReplayDocument = Pick<
  Parameters<typeof writtenTeamReplay>[0],
  'names' | 'text' | 'opener' | 'timing' | 'frameData'
>

/** Replay a saved rotation with the gear candidates supplied by its caller. */
export function replayTeamAttacks(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  rotation: TeamReplayDocument,
  gearOf: (own: SimTeam['gear']) => SimTeam['gear']
) {
  const members = teamOptMembers(database, teamId)
  try {
    return writtenTeamReplay({
      database,
      teamId,
      members,
      gender,
      teamOpt,
      ...rotation,
      includeEnergy: false,
    })?.({
      gear: gearOf(simTeamOf(members, database).gear),
      overrides: {},
    }).attacks
  } catch {
    return undefined
  }
}
