import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { ColorText } from '@genshin-optimizer/common/ui'
import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { Box } from '@mui/material'
import { statLabel } from './statPercent'

export function StatWithUnit({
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
      <span>{statLabel(statKey)}</span>
    </Box>
  )
}
export function StatColoredWithUnit({
  statKey,
  disableIcon = false,
}: {
  statKey: MainStatKey | SubstatKey
  disableIcon?: boolean
}) {
  return (
    <ColorText color={KeyMap.getVariant(statKey)}>
      <StatWithUnit statKey={statKey} disableIcon={disableIcon} />
    </ColorText>
  )
}
