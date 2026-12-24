import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'

/** A section's name, and at its end where the rest of it is */
export function SectionTitle({
  children,
  id,
  end,
}: {
  children: ReactNode
  id: string
  end?: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        minHeight: 32,
        mb: 1,
      }}
    >
      <Typography
        component="h2"
        id={id}
        sx={{ fontSize: 17, fontWeight: 650, letterSpacing: '-0.01em' }}
      >
        {children}
      </Typography>
      {end}
    </Box>
  )
}
