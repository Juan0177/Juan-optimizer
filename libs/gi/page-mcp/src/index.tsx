import { Box, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DemoApp } from './ChatDemo'
import { ChatDemo, hasDemo } from './ChatDemo'
import { SetUp } from './SetUp'

/** How ChatGPT, Claude and others get this site's calculations, and what asking them is like then */
export default function PageMcp() {
  const { t } = useTranslation(['page_mcp', 'charNames_gen'])
  const [demo, setDemo] = useState<DemoApp>('chatgpt')
  return (
    <Box
      sx={{
        display: 'grid',
        justifyContent: 'center',
        alignItems: 'start',
        gridTemplateColumns: {
          xs: 'minmax(0, 540px)',
          lg: 'minmax(0, 540px) 460px',
        },
        columnGap: 9,
        rowGap: 5,
        px: { xs: 0.5, sm: 0 },
        // (a short page: on a tall screen it starts lower, not with all the room left below it)
        pt: { xs: 3, sm: 5, lg: 'clamp(32px, 14vh, 240px)' },
        pb: 6,
      }}
    >
      <Box sx={{ pt: { lg: 5 } }}>
        <Typography
          variant="h4"
          component="h1"
          sx={{
            mb: { xs: 2, md: 3 },
            fontSize: { xs: '1.75rem', md: '2.5rem' },
            lineHeight: 1.15,
            textWrap: 'balance',
          }}
        >
          {t('title')}
        </Typography>
        <SetUp onPick={(app) => hasDemo(app) && setDemo(app)} />
      </Box>
      <ChatDemo app={demo} />
    </Box>
  )
}
