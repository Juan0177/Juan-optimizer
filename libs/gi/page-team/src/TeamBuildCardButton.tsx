import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import { BuildCardButton } from '@genshin-optimizer/gi/ui'
import { useMediaQuery, useTheme } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'

/** The open member's build card (the build its loadout uses, with the character's own stats) */
export function TeamBuildCardButton() {
  const { t } = useTranslation('ui')
  const theme = useTheme()
  const compact = !useMediaQuery(theme.breakpoints.up('md'))
  const { loadoutDatum } = useContext(TeamCharacterContext)
  return (
    <BuildCardButton
      size="small"
      variant="outlined"
      color="inherit"
      compact={compact}
      sx={{ height: 36, flexShrink: 0, whiteSpace: 'nowrap' }}
      disabledReason={
        loadoutDatum.buildType === 'tc'
          ? t(
              'buildCard.noArtifacts',
              'This build has no artifacts of yours to show on a card'
            )
          : undefined
      }
    />
  )
}
