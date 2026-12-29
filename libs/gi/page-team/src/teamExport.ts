import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  LoadoutDataExportSetting,
  LoadoutExportSetting,
} from '@genshin-optimizer/gi/db'
import { defLoadoutExportSetting } from '@genshin-optimizer/gi/db'
import { sameTcGear } from './TeamOptimize/kqmBuildTc'

/**
 * What a team's export takes of each member: the build it uses (as a TC build), or with
 * `everyBuild` its equipped, saved and TC builds; and its multi-targets. A member in `kqmBuilds`
 * uses that one in the export instead.
 */
export function teamExportSettings(
  database: ArtCharDatabase,
  teamId: string,
  {
    everyBuild,
    kqmBuilds = {},
  }: {
    everyBuild: boolean
    kqmBuilds?: Partial<Record<CharacterKey, BuildTc>>
  }
): LoadoutDataExportSetting {
  return (database.teams.get(teamId)?.loadoutData ?? []).map(
    (datum): LoadoutExportSetting => {
      const loadout = datum && database.teamChars.get(datum.teamCharId)
      if (!datum || !loadout) return defLoadoutExportSetting()
      const { key, customMultiTargets } = loadout
      const buildInUse = kqmBuilds[key]
      const { buildType, buildId, buildTcId, teamCharId } = datum
      const inUse = {
        convertEquipped: buildType === 'equipped',
        convertbuilds: buildType === 'real' && buildId ? [buildId] : [],
        convertTcBuilds: buildType === 'tc' && buildTcId ? [buildTcId] : [],
      }
      const every = () => ({
        convertEquipped: true,
        convertbuilds: database.builds
          .entriesForCharacter(key, teamCharId)
          .map(([id]) => id),
        convertTcBuilds: database.buildTcs
          .entriesForCharacter(key, teamCharId)
          // (the KQM build itself, saved before: once is enough)
          .filter(
            ([, build]) =>
              !buildInUse ||
              build.origin !== 'kqm' ||
              !sameTcGear(build, buildInUse)
          )
          .map(([id]) => id),
      })
      return {
        ...defLoadoutExportSetting(),
        ...(everyBuild ? every() : !buildInUse && inUse),
        ...(buildInUse && { buildInUse }),
        exportCustomMultiTarget: customMultiTargets?.map((_, i) => i) ?? [],
      }
    }
  )
}
