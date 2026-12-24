import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Typography } from '@mui/material'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

/** The teammates whose builds use some of these pieces */
export function TeammatesGear({
  keys,
}: {
  keys: readonly (CharacterKey | undefined)[]
}) {
  const { t } = useTranslation('page_character_optimize')
  const { gender } = useDBMeta()
  const teammates = [...new Set(keys)].filter((key) => key !== undefined)
  if (!teammates.length) return null
  return (
    <Typography sx={{ mt: 1, fontSize: 13, color: 'warning.light' }}>
      {t('buildResult.teammates', 'Uses gear of your teammates:')}{' '}
      {teammates.map((key, i) => (
        <Fragment key={key}>
          {i > 0 && ', '}
          <CharacterName characterKey={key} gender={gender} />
        </Fragment>
      ))}
    </Typography>
  )
}
