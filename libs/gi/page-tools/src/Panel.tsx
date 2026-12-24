import { CardThemed, InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'

/** A tool: its name (with how it works in its ⓘ), what sets it up at the end of that line */
export function Panel({
  title,
  info,
  end,
  children,
}: {
  title: ReactNode
  info?: ReactNode
  end?: ReactNode
  children: ReactNode
}) {
  return (
    <CardThemed
      component="section"
      sx={{
        p: { xs: 1.5, sm: 2 },
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          columnGap: 2,
          rowGap: 1,
          minHeight: 32,
        }}
      >
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
          {title}
          {info && (
            <Box
              component="span"
              sx={{ ml: 0.75, fontSize: 16, color: 'text.secondary' }}
            >
              <InfoTooltipInline title={info} />
            </Box>
          )}
        </Typography>
        {end}
      </Box>
      {children}
    </CardThemed>
  )
}

/** Figures side by side, each under its name */
export function Figures({
  figures,
}: {
  figures: { name: string; value: ReactNode; bad?: boolean }[]
}) {
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        display: 'grid',
        gap: 1,
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
      }}
    >
      {figures.map(({ name, value, bad }) => (
        <Box
          key={name}
          sx={{
            px: 1.5,
            py: 1,
            borderRadius: 1,
            bgcolor: giTokens.panelDark,
          }}
        >
          <Box component="dt" sx={{ fontSize: 13, color: 'text.secondary' }}>
            {name}
          </Box>
          <Box
            component="dd"
            sx={{
              m: 0,
              fontSize: 17,
              fontWeight: 650,
              fontVariantNumeric: 'tabular-nums',
              color: bad ? 'error.light' : undefined,
            }}
          >
            {value}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
