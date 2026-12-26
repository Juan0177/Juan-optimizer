import { meetsSetRules } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { listOf } from './SlotsUnfilled'

/** Sets named at most: with more allowed, the names say little */
const NAMED = 3

/** What a member may wear by its set rules, where they leave few 4-piece sets */
export function useAllowedSets(teamId: string) {
  const database = useDatabase()
  const { t, i18n } = useTranslation(['page_team', 'artifactNames_gen'], {
    useSuspense: false,
  })
  return useCallback(
    (characterKey: CharacterKey) => {
      const optConfigId = teamOptMembers(database, teamId).find(
        (m) => m.characterKey === characterKey
      )?.teamChar.optConfigId
      const exclusion =
        optConfigId && database.optConfigs.get(optConfigId)?.artSetExclusion
      if (!exclusion) return undefined
      const allowed = allArtifactSetKeys.filter((setKey) =>
        meetsSetRules(Array(4).fill({ setKey }), exclusion)
      )
      if (!allowed.length || allowed.length > NAMED) return undefined
      return t('teamOpt.problem.allowedSets', {
        defaultValue: 'Allowed with 4 pieces: only {{sets}}.',
        sets: listOf(
          allowed.map((setKey) => t(`artifactNames_gen:${setKey}`)),
          i18n?.language
        ),
      })
    },
    [database, teamId, t, i18n]
  )
}
