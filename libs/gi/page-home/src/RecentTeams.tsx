import { TeamCard } from '@genshin-optimizer/gi/ui'
import { Box, Button, Grid } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink, useNavigate } from 'react-router-dom'
import { SectionTitle } from './InventoryCard'

export function RecentTeams({ teamIds }: { teamIds: string[] }) {
  const { t } = useTranslation('page_home')
  const navigate = useNavigate()
  return (
    <Box sx={{ mt: 3 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
        }}
      >
        <SectionTitle>{t('inventoryCard.recentTeams')}</SectionTitle>
        <Button
          size="small"
          variant="text"
          color="inherit"
          component={RouterLink}
          to="/teams"
          sx={{ color: 'text.secondary' }}
        >
          {t('inventoryCard.allTeams')}
        </Button>
      </Box>
      <Grid container spacing={1.5} columns={{ xs: 1, md: 2 }}>
        {teamIds.map((teamId) => (
          <Grid item key={teamId} xs={1}>
            <TeamCard
              teamId={teamId}
              onClick={(ck) =>
                navigate(ck ? `/teams/${teamId}/${ck}` : `/teams/${teamId}`)
              }
            />
          </Grid>
        ))}
      </Grid>
    </Box>
  )
}
