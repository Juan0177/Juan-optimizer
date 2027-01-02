import type { BurstEvery, TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { optimizeTeamKqm } from './kqm'
import { kqmBuildWorkers } from './kqmBuildPool'
import type { KqmMeasuredEnergy } from './kqmEnergy'
import { kqmMeasuredEnergy, withMeasuredEnergy } from './kqmEnergy'
import type { KqmQuickRun } from './kqmQuickRun'
import { backgroundKqmReplay } from './kqmReplayClient'
import type { KqmSwitches } from './kqmSwitches'
import { kqmOwnSwitches, timedSwitches, withTimedSwitches } from './kqmSwitches'
import { kqmSimTeam } from './kqmTeam'
import type { KqmResult, KqmRunArgs } from './kqmTypes'

/** A run of a rotation that is tried, not written */
export interface KqmTriedArgs
  extends Pick<
    KqmRunArgs,
    | 'database'
    | 'teamId'
    | 'gender'
    | 'teamOpt'
    | 'attackStates'
    | 'isCancelled'
    | 'onStep'
    | 'keepWorkers'
    | keyof KqmQuickRun
  > {
  rotation: Omit<Parameters<typeof backgroundKqmReplay>[0], 'members'>
  /** Members whose Burst cadence is set by hand: played so, the rest measured */
  fixed?: BurstEvery
}

/** What a rotation that is tried changes of the settings, as writing it would */
export interface KqmTriedSettings {
  /** Its Automatic ER */
  measured?: KqmMeasuredEnergy
  /** KQM's switches with the buffs it times on */
  switches?: KqmSwitches
}

/** A tried run's settings */
export const withTriedSettings = (
  teamOpt: TeamOpt,
  { measured, switches }: KqmTriedSettings
): TeamOpt => {
  const { kqm = defaultTeamOptKqm, ...others } = withMeasuredEnergy(
    teamOpt,
    measured
  )
  return { ...others, kqm: { ...kqm, ...switches } }
}

/** KQM's switches as the rotation sets them once it is written */
function switchesOf(
  rotation: Parameters<typeof writtenKqmReplay>[0],
  members: TeamOptMember[]
): KqmSwitches | undefined {
  const { database, teamId, teamOpt } = rotation
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const { constellations, gear } = kqmSimTeam(members, database, kqm)
  let timed: ReturnType<typeof timedSwitches> | undefined
  writtenKqmReplay(rotation)?.({
    constellations,
    gear,
    overrides: {},
    recordMeters: false,
    wantsEnergy: () => false,
    onPlay: (sim) => {
      timed = timedSwitches(
        sim,
        members.map((m) => m.characterKey)
      )
    },
  })
  return (
    timed && withTimedSwitches(kqmOwnSwitches(database, teamId, kqm), timed)
  )
}

/** Its Automatic ER and switches worked out from it, as writing it would, then its builds */
export async function triedKqmRun({
  rotation,
  fixed,
  ...args
}: KqmTriedArgs): Promise<
  ({ result: KqmResult } & KqmTriedSettings) | undefined
> {
  const { database, teamId, isCancelled } = args
  const members = teamOptMembers(database, teamId)
  const own = { ...rotation, database, members }
  const first = backgroundKqmReplay({ ...own, teamOpt: args.teamOpt }, true)
  const measured = await kqmMeasuredEnergy({
    members,
    teamOpt: args.teamOpt,
    replay: first.replay,
    fixed,
  }).finally(first.close)
  if (isCancelled?.()) return undefined
  const switches = switchesOf(
    { ...own, teamOpt: withMeasuredEnergy(args.teamOpt, measured) },
    members
  )
  const teamOpt = withTriedSettings(args.teamOpt, { measured, switches })
  const player = backgroundKqmReplay({ ...own, teamOpt }, true)
  try {
    const result = await optimizeTeamKqm({
      ...args,
      teamOpt,
      builders: kqmBuildWorkers,
      replay: player.replay,
    })
    return result && { result, measured, switches }
  } finally {
    player.close()
  }
}
