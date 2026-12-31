import type { BurstEvery } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { optimizeTeamKqm } from './kqm'
import { kqmBuildWorkers } from './kqmBuildPool'
import type { KqmMeasuredEnergy } from './kqmEnergy'
import { kqmMeasuredEnergy, withMeasuredEnergy } from './kqmEnergy'
import type { KqmQuickRun } from './kqmQuickRun'
import { backgroundKqmReplay } from './kqmReplayClient'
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

/** Its Automatic ER worked out from it, as writing it would, then its builds */
export async function triedKqmRun({
  rotation,
  fixed,
  ...args
}: KqmTriedArgs): Promise<
  { result: KqmResult; measured?: KqmMeasuredEnergy } | undefined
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
  const teamOpt = withMeasuredEnergy(args.teamOpt, measured)
  const player = backgroundKqmReplay({ ...own, teamOpt }, true)
  try {
    const result = await optimizeTeamKqm({
      ...args,
      teamOpt,
      builders: kqmBuildWorkers,
      replay: player.replay,
    })
    return result && { result, measured }
  } finally {
    player.close()
  }
}
