import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { tokens } from './ui'

/**
 * Folds its content away or unfolds it by CSS alone (its row's height, nothing measured in
 * script), so many at once stay smooth. Folded, the content stays mounted, hidden and out of the
 * tab order. `bleed` lets the content reach that far past its sides (full-width rows in a padded
 * card).
 */
export function Unfold({
  open = false,
  openWhen,
  duration,
  bleed = 0,
  children,
}: {
  open?: boolean
  /** An ancestor's selector that opens it, by CSS alone (nothing re-renders) */
  openWhen?: string
  /** ms */
  duration: number
  /** In spacing units */
  bleed?: number
  children: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateRows: open ? '1fr' : '0fr',
        transition: `grid-template-rows ${duration}ms ${tokens.ease}`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        ...(openWhen && { [`${openWhen} &`]: { gridTemplateRows: '1fr' } }),
      }}
    >
      <Box
        sx={{
          minHeight: 0,
          overflow: 'hidden',
          mx: -bleed,
          px: bleed,
          visibility: open ? 'visible' : 'hidden',
          transition: `visibility 0s linear ${open ? 0 : duration}ms`,
          ...(openWhen && {
            [`${openWhen} &`]: { visibility: 'visible', transitionDelay: '0s' },
          }),
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
