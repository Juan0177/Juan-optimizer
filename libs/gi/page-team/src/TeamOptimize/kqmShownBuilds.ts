import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmMemberConstellation,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { kqmBuildTc } from './kqmBuildTc'
import { teamRunKey } from './runScope'
import { kqmFinishedRun } from './useKqmRun'

/** A KQM result and the settings its run had */
interface ShownKqm {
  result: KqmResult
  kqm: TeamOpt['kqm']
}

/** What the open KQM tab shows of a team: its run's builds, or with other equipment picked there */
const onTab = new Map<string, ShownKqm>()

/** Keeps what the KQM tab shows, for what the team's header exports; gives back what ends it */
export function showKqmBuilds(
  database: ArtCharDatabase,
  teamId: string,
  shown: ShownKqm
) {
  const key = teamRunKey(database, teamId)
  onTab.set(key, shown)
  return () => {
    if (onTab.get(key) === shown) onTab.delete(key)
  }
}

/** What the KQM tab shows of a team: with the equipment picked there, else its last run's */
export function shownKqm(
  database: ArtCharDatabase,
  teamId: string
): ShownKqm | undefined {
  const shown = onTab.get(teamRunKey(database, teamId))
  if (shown) return shown
  const run = kqmFinishedRun(database, teamId)
  return run && { result: run.result, kqm: run.runTeamOpt.kqm }
}

/** The constellation and talents a KQM result counts a member at */
export const kqmMemberLevels = (
  characterKey: CharacterKey,
  { result, kqm }: ShownKqm
) => ({
  constellation:
    result.constellations[characterKey] ??
    kqmMemberConstellation(characterKey, kqm),
  talent: kqmTalentLevel(kqm),
})

export const hasKqmBuilds = (database: ArtCharDatabase, teamId: string) =>
  Object.values(shownKqm(database, teamId)?.result.builds ?? {}).some(Boolean)

/** The team's KQM builds as theorycraft builds (`kqmBuildTc`): those its KQM tab shows, else its last run's */
export function kqmTcBuilds(
  database: ArtCharDatabase,
  teamId: string,
  name: string
): Partial<Record<CharacterKey, BuildTc>> {
  const shown = shownKqm(database, teamId)
  if (!shown) return {}
  return Object.fromEntries(
    teamOptMembers(database, teamId).flatMap(({ characterKey }) => {
      const build = shown.result.builds[characterKey]
      return build
        ? [
            [
              characterKey,
              kqmBuildTc(characterKey, build, {
                ...kqmMemberLevels(characterKey, shown),
                name,
              }),
            ],
          ]
        : []
    })
  )
}
