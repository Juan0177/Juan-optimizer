import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import SmartToyRoundedIcon from '@mui/icons-material/SmartToyRounded'
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'

const hiddenKey = 'GOAgentsCardHidden'

/** That ChatGPT, Claude and others can calculate with this site too, until it is hidden */
export default function AgentsCard() {
  const { t } = useTranslation('page_home')
  const titleId = useId()
  const [isHidden, setIsHidden] = useState(
    () => localStorage.getItem(hiddenKey) === '1'
  )
  if (isHidden) return null
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        pl: { xs: 2, md: 2.5 },
        pr: 1.5,
        py: 1.5,
        borderRadius: '12px',
        bgcolor: giTokens.panel,
        border: `1px solid ${giTokens.hairline}`,
      }}
    >
      <SmartToyRoundedIcon sx={{ color: 'text.secondary' }} />
      <Typography
        component="h2"
        id={titleId}
        sx={{ flexGrow: 1, fontSize: 15, fontWeight: 650, lineHeight: 1.35 }}
      >
        {t('agents.title', 'Ask ChatGPT or Claude about your team')}
      </Typography>
      <Button
        variant="outlined"
        color="inherit"
        size="small"
        component={RouterLink}
        to="/mcp"
        sx={{ flexShrink: 0 }}
      >
        {t('agents.setUp', 'Set it up')}
      </Button>
      <Tooltip title={t('gettingStarted.hide')}>
        <IconButton
          size="small"
          onClick={() => {
            localStorage.setItem(hiddenKey, '1')
            setIsHidden(true)
          }}
          sx={{ color: 'text.secondary' }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  )
}
