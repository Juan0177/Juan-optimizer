import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { captureRunGear } from '../TeamOptimize/runGear'
import { teamRoster } from '../TeamOptimize/runScope'
import {
  damageInputsKey,
  inventoryRequirementsKey,
} from '../TeamOptimize/useTeamOpt'
import { testTeam } from './testTeam'

/** A team doing 100K, with a saved result of 120K found with another weapon and flower */
export function teamWithRun(
  settings: Partial<TeamOpt> = {},
  /** The found flower's (absent: as the worn one) */
  flowerLevel?: number
) {
  const { database, teamId } = testTeam(
    [
      { key: 'HuTao', weapon: 'DragonsBane', set: 'CrimsonWitchOfFlames' },
      { key: 'Bennett', weapon: 'FavoniusSword' },
    ],
    { teamOpt: { ...initTeamOpt(), rotationTime: 20, ...settings } }
  )
  const [huTao, bennett] = teamOptMembers(database, teamId)
  const worn = database.arts.get(huTao.artifactIds.flower)!
  const flower = database.arts.new({
    ...worn,
    level: flowerLevel ?? worn.level,
    location: '',
  })
  const weapon = database.weapons.new({
    ...database.weapons.get(huTao.weaponId)!,
    key: 'StaffOfHoma',
    location: '',
  })
  const result = {
    builds: {
      HuTao: { ...huTao.artifactIds, flower },
      Bennett: { ...bennett.artifactIds },
    },
    weapons: { HuTao: weapon, Bennett: bennett.weaponId },
    after: { total: 2_400_000 },
  }
  const { teamOpt, enemyOverride } = database.teams.get(teamId)!
  database.teamOptResults.setRun(teamId, {
    savedAt: 1,
    seconds: 1,
    roster: teamRoster(database, teamId),
    requirementsKey: inventoryRequirementsKey(database, teamId),
    inputsKey: damageInputsKey(database, teamId),
    gearKey: captureRunGear(database, teamId)(result as never),
    teamOpt: teamOpt!,
    enemy: { enemyOverride },
    result,
  } as never)
  return { database, teamId, huTao, weapon, flower, worn }
}
