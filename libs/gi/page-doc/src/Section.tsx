import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'

/** A part of a page of the documentation: its heading, then text (`p`) and code */
export function Section({
  title,
  children,
}: {
  title: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="section"
      sx={{
        display: 'grid',
        gap: 1.5,
        minWidth: 0,
        fontSize: 14,
        lineHeight: 1.6,
        '& p': { m: 0, maxWidth: '80ch' },
      }}
    >
      <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
        {title}
      </Typography>
      {children}
    </Box>
  )
}
