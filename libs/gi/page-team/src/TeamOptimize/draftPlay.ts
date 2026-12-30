import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  backgroundKqmReplay,
  kqmTeamOverrides,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import {
  previewEvaluation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { HEXEREI_CHARACTERS } from '@genshin-optimizer/engine/sim'
import type {
  RotationPace,
  RunAttackState,
  WrittenOptions,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import {
  playedAttackStates,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { simTeamFor, usedRotation } from './rotationReplay'
import { scopeAttacks } from './rotationStore'

/** What a rotation deals per rotation, in all and by member, and how long one takes (s) */
export interface RotationDps {
  evaluation: Pick<TeamOptEvaluation, 'total' | 'members'>
  seconds: number
  pace?: RotationPace
}

/** A KQM result shown, and what it was found with */
export interface ShownKqmRun {
  teamOpt: TeamOpt
  result: KqmResult
}

export type DraftPlayArgs = Pick<
  WrittenOptions,
  | 'database'
  | 'teamId'
  | 'gender'
  | 'members'
  | 'names'
  | 'text'
  | 'opener'
  | 'timing'
  | 'frameData'
  | 'burstEvery'
>

/**
 * What Team optimize shows for a written rotation once it is used, with the gear the members wear:
 * from its play (`result`), as `applyWritten` saves it
 */
export async function teamDraftDps(
  { database, teamId, gender, members }: DraftPlayArgs,
  result: WrittenRotation,
  /** The states its attacks get from the fight (Wolf's Gravestone's uptime) */
  states: readonly RunAttackState[] | undefined,
  isCancelled: () => boolean
): Promise<RotationDps | undefined> {
  const teamOpt = database.teams.get(teamId)?.teamOpt
  const keys = members.map((m) => m.characterKey)
  const used = usedRotation(result, keys, scopeAttacks(database, teamId))
  if (!teamOpt || !used) return undefined
  const evaluation = await previewEvaluation(
    database,
    teamId,
    gender,
    {
      ...teamOptCurrentSettings(
        database,
        teamId,
        { ...teamOpt, attacks: used.attacks },
        states
      ),
      // (using it takes their homework as done)
      extraConditionals: Object.fromEntries(
        keys
          .filter((key) => HEXEREI_CHARACTERS.includes(key))
          .map((key) => [key, { [key]: { lockHomework: 'on' } }])
      ),
    },
    isCancelled
  )
  return evaluation && { evaluation, seconds: used.seconds }
}

/** What a written rotation deals with the builds of a KQM result, played and counted as its run does */
export async function kqmDraftDps(
  args: DraftPlayArgs,
  { teamOpt, result }: ShownKqmRun,
  isCancelled: () => boolean
): Promise<RotationDps | undefined> {
  const { database, teamId, gender, members, burstEvery } = args
  const { text, opener, timing, frameData, names } = args
  const player = backgroundKqmReplay(
    {
      database,
      teamId,
      gender,
      members,
      names,
      teamOpt,
      text,
      opener,
      timing,
      frameData,
    },
    false,
    true
  )
  try {
    const played = await player.replay?.({
      constellations: result.constellations,
      gear: simTeamFor(members, database, teamOpt.kqm, result.builds).gear,
      overrides: kqmTeamOverrides(database, teamId, teamOpt, result),
      burstEvery,
    })
    if (!played?.rotationTime || isCancelled()) return undefined
    const states = playedAttackStates(result.played)
    const attacks = states?.length
      ? withAttackStates(played.attacks, states)
      : played.attacks
    const overrides = kqmTeamOverrides(database, teamId, teamOpt, {
      ...result,
      played: { ...played, attacks },
    })
    const evaluation = await previewEvaluation(
      database,
      teamId,
      gender,
      { arts: overrides.arts ?? {}, attacks, onField: teamOpt.onField },
      isCancelled,
      overrides
    )
    return (
      evaluation && {
        evaluation,
        seconds: played.rotationTime,
        pace: played.pace,
      }
    )
  } finally {
    player.close()
  }
}
