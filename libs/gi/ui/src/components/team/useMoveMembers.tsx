import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Box } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { teamMemberKeys } from './TeamCard'

/**
 * Saves the order of a team's members (`moveMembers`: false when they aren't its members any more);
 * `said` tells a screen reader, render it once
 */
export function useMoveMembers() {
  const { t } = useTranslation(['page_teams', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [moved, setMoved] = useState('')
  const moveMembers = useCallback(
    (teamId: string, members: readonly string[]) => {
      const ids = (database.teams.get(teamId)?.loadoutData ?? []).map(
        (datum) => datum?.teamCharId
      )
      const left = [...members]
      const order = ids.map((id, place) =>
        id ? ids.indexOf(left.shift() ?? '') : place
      )
      if (left.length || !database.teams.moveMembers(teamId, order))
        return false
      const { name, loadoutData } = database.teams.get(teamId)!
      setMoved(
        t('page_teams:card.membersMoved', {
          defaultValue: '{{team}} is now {{members}}',
          team: name,
          members: teamMemberKeys(database, loadoutData)
            .map((key) =>
              t(`charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`)
            )
            .join(', '),
        })
      )
      return true
    },
    [database, gender, t]
  )
  return {
    moveMembers,
    said: (
      <Box role="status" sx={visuallyHidden}>
        {moved}
      </Box>
    ),
  }
}
