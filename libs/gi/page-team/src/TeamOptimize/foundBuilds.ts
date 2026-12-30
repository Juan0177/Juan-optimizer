import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  allArtifactSlotKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'
import {
  defaultInitialWeaponKey,
  initCharTC,
  toBuildTc,
} from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import {
  changedMembers,
  defaultBuildNameFormat,
  formatSavedBuildName,
} from './apply'
import { shownOnTab } from './shownOnTab'

interface FoundBuilds {
  result: TeamOptResult
  /** What the tab says they do; absent: the team was changed since */
  damage?: { total: number; seconds: number }
}

const onTab = shownOnTab<FoundBuilds>()
/** Keeps the result the Team optimize tab shows; gives back what ends it */
export const showFoundBuilds = onTab.show
export const shownFoundBuilds = onTab.get

/**
 * The builds the Team optimize tab shows for members who don't wear them, as theorycraft builds:
 * a run found them, or they were picked in its result
 */
export function foundTcBuilds(
  database: ArtCharDatabase,
  teamId: string
): Partial<Record<CharacterKey, BuildTc>> {
  const result = onTab.get(database, teamId)?.result
  if (!result) return {}
  const name = formatSavedBuildName(
    defaultBuildNameFormat(),
    database.teams.get(teamId)?.name ?? ''
  )
  return Object.fromEntries(
    changedMembers(database, teamId, result).map((member) => {
      const { characterKey } = member
      const pieces = result.builds[characterKey] ?? member.artifactIds
      const build = toBuildTc(
        initCharTC(
          characterKey,
          defaultInitialWeaponKey(getCharStat(characterKey).weaponType)
        ),
        database.weapons.get(result.weapons[characterKey] ?? member.weaponId),
        allArtifactSlotKeys.map((slotKey) => database.arts.get(pieces[slotKey]))
      )
      for (const slotKey of allArtifactSlotKeys)
        if (!pieces[slotKey]) build.artifact.slots[slotKey].isEmpty = true
      return [characterKey, { ...build, name }]
    })
  )
}
