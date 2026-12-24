import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { formatGain } from '../../../../TeamOptimize/format'
import { numSx, type } from '../../../../TeamOptimize/ui'

/** What a generated build gives for the target, and how much more than the open build */
export function BuildFigure({
  name,
  value,
  gain,
}: {
  name?: ReactNode
  value: string
  /** The change from the open build (0.031: +3.1%) */
  gain?: number
}) {
  return (
    <Box
      sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}
    >
      <Typography component="span" sx={type.stat}>
        {value}
      </Typography>
      {gain !== undefined && Math.abs(gain) >= 0.0005 && (
        <Typography
          component="span"
          sx={{
            fontSize: 13.5,
            fontWeight: 650,
            color: gain > 0 ? 'success.light' : 'error.light',
            ...numSx,
          }}
        >
          {formatGain(gain)}
        </Typography>
      )}
      {name && (
        <Typography component="span" noWrap sx={{ ...type.label, minWidth: 0 }}>
          {name}
        </Typography>
      )}
    </Box>
  )
}
