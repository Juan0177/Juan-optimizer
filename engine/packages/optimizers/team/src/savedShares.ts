import {
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { teamOptResultGear } from './display'
import { evaluateTeamRotation, sharesReactions, withShares } from './evaluate'
import type { TeamOptResult } from './solveTypes'

type Gear = Pick<TeamOptResult, 'builds' | 'weapons'>

/** A saved result that counts shared reactions for who triggers them, counted for their contributors */
export function teamOptResultWithShares(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt,
  result: TeamOptResult
): TeamOptResult {
  const attacks = result.attacks ?? teamOpt.attacks
  if (!sharesReactions(attacks) || result.after.shared) return result
  const { gender } = database.dbMeta.get()
  const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const isComplete = ({ builds, weapons }: Gear) =>
    Object.values(builds).every((build) =>
      Object.values(build ?? {}).every((id) => !id || database.arts.get(id))
    ) && Object.values(weapons).every((id) => !id || database.weapons.get(id))
  const evaluationOf = (from?: Gear) =>
    from && !isComplete(from)
      ? undefined
      : evaluateTeamRotation(database, teamId, gender, {
          attacks,
          ...(from ? teamOptResultGear(database, teamId, from) : { arts: {} }),
          mainStatAssumptionLevel: teamOpt.assumeMaxMain ? 20 : 0,
          onField: teamOpt.onField,
          ...teamOptExtraBuffs(teamOpt, keys),
        })
  return {
    ...result,
    before: withShares(result.before, evaluationOf()),
    after: withShares(result.after, evaluationOf(result)),
    ...(result.alternatives && {
      alternatives: result.alternatives.map((other) => ({
        ...other,
        after: withShares(
          other.after,
          evaluationOf({ builds: other.builds, weapons: result.weapons })
        ),
      })),
    }),
  }
}
