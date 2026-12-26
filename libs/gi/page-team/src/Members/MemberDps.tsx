import { Box, Skeleton, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { formatRateShort, formatShare } from '../TeamOptimize/format'
import { numSx } from '../TeamOptimize/ui'

/** Its part of the rotation's DPS */
export function MemberDps({
  damage,
  total,
  rotationTime,
}: {
  damage: number | undefined
  total: number | undefined
  /** What `damage` is dealt in (undefined: it is DPS already) */
  rotationTime?: number
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip
      arrow
      title={t('teamOpt.result.shareDps', 'Its share of the team’s DPS')}
    >
      <Box sx={{ flexShrink: 0, textAlign: 'right', ...numSx }}>
        <Typography
          component="span"
          sx={{
            display: 'block',
            minWidth: 56,
            fontSize: 22,
            fontWeight: 750,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
            ...numSx,
          }}
        >
          {damage === undefined ? (
            <Skeleton />
          ) : (
            formatRateShort(damage, rotationTime)
          )}
        </Typography>
        <Typography
          component="span"
          sx={{
            display: 'block',
            mt: 0.25,
            fontSize: 12,
            fontWeight: 550,
            whiteSpace: 'nowrap',
            color: 'text.secondary',
            ...numSx,
          }}
        >
          {t('teamOpt.result.dpsUnit', 'DPS')}
          {damage !== undefined &&
            !!total &&
            ` · ${formatShare(damage / total)}`}
        </Typography>
      </Box>
    </Tooltip>
  )
}
