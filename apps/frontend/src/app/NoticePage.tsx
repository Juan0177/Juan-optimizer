import { CardThemed } from '@genshin-optimizer/common/ui'
import { theme } from '@genshin-optimizer/gi/theme'
import {
  Box,
  CssBaseline,
  StyledEngineProvider,
  ThemeProvider,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect } from 'react'

export const noticePadding = { xs: 2, sm: 2.5 }

/** A page shown instead of the app: what happened, what to do about it, and anything more below */
export function NoticePage({
  title,
  body,
  actions,
  children,
}: {
  title: string
  body: ReactNode
  actions: ReactNode
  children?: ReactNode
}) {
  useEffect(() => {
    document.title = title
  }, [title])
  return (
    <StyledEngineProvider injectFirst>
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        <Box
          component="main"
          sx={{
            minHeight: '100vh',
            display: 'grid',
            alignContent: 'center',
            justifyContent: 'center',
            gridTemplateColumns: `minmax(0, ${children ? 880 : 480}px)`,
            gap: 1.5,
            p: { xs: 1.5, sm: 3 },
          }}
        >
          <CardThemed sx={{ p: noticePadding }}>
            <Typography
              component="h1"
              sx={{ fontSize: 22, fontWeight: 650, letterSpacing: '-0.015em' }}
            >
              {title}
            </Typography>
            <Typography
              component="div"
              sx={{ mt: 0.75, fontSize: 15, color: 'text.secondary' }}
            >
              {body}
            </Typography>
            <Box sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {actions}
            </Box>
          </CardThemed>
          {children}
        </Box>
      </ThemeProvider>
    </StyledEngineProvider>
  )
}
