import { useBottomBar } from '@genshin-optimizer/common/ui'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { tokens } from '../../../../TeamOptimize/ui'

/**
 * The tab's footer: sticks to the bottom of the screen while the filters above are being set, so
 * choosing the target and generating never needs a scroll; settles in place above the results once
 * they are scrolled into view. While stuck, the floating buttons (Feedback) sit above it.
 * Below md the target gets a row, the build and thread counts another, the rest a third.
 */
export function ActionBar({
  note,
  target,
  builds,
  threads,
  gpu,
  notify,
  generate,
}: {
  /** A strip across the top */
  note?: ReactNode
  target: ReactNode
  builds: ReactNode
  threads: ReactNode
  gpu: ReactNode
  notify: ReactNode
  generate: ReactNode
}) {
  const ref = useBottomBar<HTMLDivElement>()
  return (
    <Box
      ref={ref}
      sx={{
        position: 'sticky',
        bottom: { xs: 8, sm: 12 },
        zIndex: 3,
        borderRadius: tokens.radius.panel,
        bgcolor: tokens.raised,
        border: `1px solid ${tokens.hairlineStrong}`,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
      }}
    >
      {note && (
        <Box
          sx={{
            overflow: 'hidden',
            // (inside the border)
            borderRadius: '11px 11px 0 0',
          }}
        >
          {note}
        </Box>
      )}
      <Box
        sx={{
          display: 'flex',
          flexWrap: { xs: 'wrap', md: 'nowrap' },
          gap: 1,
          px: { xs: 1.25, sm: 2 },
          py: { xs: 1.25, sm: 1.5 },
          '& > *': { display: 'flex', flexShrink: 0 },
          // (one can be in a tooltip's box)
          '& > * > *': { flexGrow: 1 },
          '& .MuiButton-root': {
            flexGrow: 1,
            minWidth: 40,
            height: { xs: 36, sm: 40 },
            whiteSpace: 'nowrap',
          },
        }}
      >
        <Box
          sx={{
            // (the target's name is what gives way)
            flex: { xs: '1 0 100%', md: '0 1 520px' },
            minWidth: 0,
            mr: { md: 'auto' },
          }}
        >
          {target}
        </Box>
        <Box sx={halfSx}>{builds}</Box>
        <Box sx={halfSx}>{threads}</Box>
        <Box>{gpu}</Box>
        <Box>{notify}</Box>
        <Box sx={{ flexGrow: { xs: 1, md: 0 }, ml: { md: 1 } }}>{generate}</Box>
      </Box>
    </Box>
  )
}

const halfSx = { flex: { xs: '1 0 calc(50% - 4px)', md: 'none' } } as const
