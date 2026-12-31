import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
/**
 * A Cardheader thta also has space for an avatar element
 */
export function CardHeaderCustom({
  avatar,
  title,
  titleId,
  action,
  compact = false,
  className,
}: {
  avatar?: ReactNode
  title: ReactNode
  /** Of a part of the page or a window that is named by this title */
  titleId?: string
  action?: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <Box
      className={className}
      display="flex"
      gap={1}
      p={compact ? 1.5 : 2}
      alignItems="center"
    >
      {avatar}
      <Typography
        id={titleId}
        component={titleId ? 'h2' : 'h4'}
        variant={compact ? 'subtitle2' : 'subtitle1'}
        sx={{ flexGrow: 1 }}
      >
        {title}
      </Typography>
      {action && <Typography variant="caption">{action}</Typography>}
    </Box>
  )
}
