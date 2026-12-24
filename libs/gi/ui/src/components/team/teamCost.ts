import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  isLimitedCharacter,
  isLimitedWeapon,
} from '@genshin-optimizer/gi/stats'

export type TeamCostPart = {
  copies: number
} & (
  | { character: CharacterKey; constellation: number }
  | { weapon: WeaponKey; refinement: number }
)

/**
 * What a team costs in limited 5★ copies, on the builds it has: a character counts 1 at C0 and 7 at
 * C6, a weapon 1 at R1 and 5 at R5. Standard banner and free 5★ count nothing.
 */
export function teamCost(
  database: ArtCharDatabase,
  teamId: string
): { total: number; parts: TeamCostPart[] } {
  const parts = (database.teams.get(teamId)?.loadoutData ?? []).flatMap(
    (datum): TeamCostPart[] => {
      const key = datum && database.teamChars.get(datum.teamCharId)?.key
      if (!key) return []
      const theorycraft =
        datum.buildType === 'tc'
          ? database.buildTcs.get(datum.buildTcId)?.character
          : undefined
      const constellation =
        (theorycraft ?? database.chars.get(key))?.constellation ?? 0
      const { key: weapon, refinement } = database.teams.getLoadoutWeapon(datum)
      return [
        ...(isLimitedCharacter(key)
          ? [{ character: key, constellation, copies: constellation + 1 }]
          : []),
        ...(isLimitedWeapon(weapon)
          ? [{ weapon, refinement, copies: refinement }]
          : []),
      ]
    }
  )
  return { total: parts.reduce((sum, { copies }) => sum + copies, 0), parts }
}
