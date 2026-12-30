import { LocalStorageUsageCard } from '@genshin-optimizer/common/react-util'
import { PageHeader } from '@genshin-optimizer/common/ui'
import { DriveSyncCard, useShown } from '@genshin-optimizer/gi/drive-sync/card'
import { DatabaseCard } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import LanguageCard from './LanguageCard'
import { SnowToggle } from './SnowToggle'
import { UsageCard } from './UsageCard'

export default function PageSettings() {
  const { t } = useTranslation('ui')
  const { account } = useShown()

  return (
    <Box display="flex" flexDirection="column" gap={2} sx={{ mb: 1 }}>
      <PageHeader title={t('tabs.setting')} />
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        <LanguageCard />
        <SnowToggle />
      </Box>
      <DriveSyncCard />
      <DatabaseCard isSynced={!!account} />
      <LocalStorageUsageCard />
      <UsageCard />
    </Box>
  )
}
