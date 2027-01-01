import {
  evaluateTeamNodes,
  sharesReactions,
  withShares,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamRotationNodes } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { kqmTeamOverrides } from './kqmTeam'
import type { KqmResult } from './kqmTypes'

/** A saved result that counts shared reactions for who triggers them, counted for their contributors */
export function kqmResultWithShares(
  database: ArtCharDatabase,
  teamId: string,
  /** The settings it was run with */
  teamOpt: TeamOpt,
  result: KqmResult
): KqmResult {
  const attacks = result.played?.attacks ?? teamOpt.attacks
  if (!sharesReactions(attacks) || result.after.shared) return result
  const { gender } = database.dbMeta.get()
  const overrides = kqmTeamOverrides(database, teamId, teamOpt, result)
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...overrides,
    arts: overrides.arts ?? {},
    attacks,
    onField: teamOpt.onField,
  })
  return {
    ...result,
    after: withShares(
      result.after,
      nodes && evaluateTeamNodes(database, teamId, attacks, nodes)
    ),
  }
}
