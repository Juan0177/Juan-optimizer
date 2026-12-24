import { Box } from '@mui/material'
import type { ReactNode } from 'react'

/** A build's six pieces: side by side, in rows of three, or of two on a phone */
export function GearTiles({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gridAutoRows: '1fr',
          '@container (min-width: 460px)': {
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          },
          '@container (min-width: 1000px)': {
            gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
          },
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
