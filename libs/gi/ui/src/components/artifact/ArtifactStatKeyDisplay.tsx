import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { statPercent } from '../stat/statPercent'

// Special consideration for artifact stats, by displaying % behind hp_, atk_ and def_.
export function ArtifactStatWithUnit({
  statKey,
}: {
  statKey: MainStatKey | SubstatKey
}) {
  const { t: tk } = useTranslation('statKey_gen')
  return (
    <span>
      {tk(statKey)}
      {statPercent(statKey)}
    </span>
  )
}
export function ArtifactIconStatWithUnit({
  statKey,
  disableIcon = false,
}: {
  statKey: MainStatKey | SubstatKey
  disableIcon?: boolean
}) {
  return (
    <Box component="span" display="flex" alignItems="center" gap={1}>
      {!disableIcon && (
        <StatIcon statKey={statKey} iconProps={iconInlineProps} />
      )}
      <ArtifactStatWithUnit statKey={statKey} />
    </Box>
  )
}
