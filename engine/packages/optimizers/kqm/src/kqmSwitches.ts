import { layeredAssignment } from '@genshin-optimizer/common/util'
import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { rotationBuffDefaults } from '@genshin-optimizer/engine/sim'
import {
  countedSwitches,
  GEAR_KEYS,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOptKqm } from '@genshin-optimizer/gi/db'

/** KQM's own switches: the team's and the members' */
export type KqmSwitches = Pick<TeamOptKqm, 'passives' | 'teamConditional'>

/**
 * KQM's own switches, or what it starts with: the team's and the members' kits' (their gear's are
 * KQM's own already), none for what the team's rotation times, which its attacks list
 */
export function kqmOwnSwitches(
  database: ArtCharDatabase,
  teamId: string,
  { passives, teamConditional }: KqmSwitches
): KqmSwitches {
  const own = structuredClone(passives ?? {})
  const team = database.teams.get(teamId)
  if (teamConditional || !team) return { passives: own, teamConditional }
  for (const { characterKey, teamChar } of teamOptMembers(database, teamId))
    for (const [item, states] of Object.entries(
      countedSwitches(team.teamOpt, characterKey, teamChar.conditional ?? {})
    ) as [string, unknown][]) {
      if (GEAR_KEYS.has(item) || !states || typeof states !== 'object') continue
      for (const [name, value] of Object.entries(states)) {
        if (typeof value !== 'string' || !value) continue
        const values = ((own[characterKey] ??= {})[item] ??= {})
        values[name] ??= value
      }
    }
  return {
    passives: own,
    teamConditional: structuredClone(
      countedSwitches(team.teamOpt, 'team', team.conditional)
    ),
  }
}

/** The buffs a played rotation times, of the team and its members, as most hits find them */
export const timedSwitches = (
  sim: SimulationResult,
  keys: readonly CharacterKey[]
) =>
  rotationBuffDefaults(sim).filter(
    ({ owner }) => owner === 'team' || keys.includes(owner)
  )

/**
 * KQM's switches with the buffs its rotation times on: its tab lists them so, and the attacks
 * outside them turn them off
 */
export function withTimedSwitches(
  { passives, teamConditional }: KqmSwitches,
  timed: ReturnType<typeof timedSwitches>
): KqmSwitches {
  const team = structuredClone(
    teamConditional ?? { resonance: {}, reaction: {} }
  )
  const own = structuredClone(passives ?? {})
  for (const { owner, path, value } of timed)
    layeredAssignment(
      owner === 'team' ? team : (own[owner] ??= {}),
      path,
      value
    )
  return { passives: own, teamConditional: team }
}
