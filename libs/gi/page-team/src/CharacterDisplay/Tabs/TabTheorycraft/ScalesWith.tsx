import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import {
  ArtifactStatWithUnit,
  OptTargetContext,
} from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { type } from '../../../TeamOptimize/ui'

/** The substats the target and the constraints read: only they get rolls */
export function ScalesWith() {
  const { t } = useTranslation('page_character')
  const { scalesWith } = useContext(OptTargetContext)
  const substats = allSubstatKeys.filter((key) => scalesWith.has(key))
  if (!substats.length) return null
  return (
    <Typography
      component="div"
      sx={{
        ...type.label,
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 0.25,
      }}
    >
      {t('tabTheorycraft.rollsGoTo', 'Rolls go to')}
      {substats.map((key) => (
        <Box
          key={key}
          component="span"
          sx={{ color: 'text.primary', whiteSpace: 'nowrap' }}
        >
          <StatIcon statKey={key} iconProps={iconInlineProps} />{' '}
          <ArtifactStatWithUnit statKey={key} />
        </Box>
      ))}
    </Typography>
  )
}
