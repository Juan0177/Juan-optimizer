import { LocalStorageUsageCard } from '@genshin-optimizer/common/react-util'
import { PageHeader } from '@genshin-optimizer/common/ui'
import { DriveSyncCard, useShown } from '@genshin-optimizer/gi/drive-sync/card'
import {
  DatabaseCard,
  NavLayoutToggle,
  ThemeToggle,
} from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import LanguageCard from './LanguageCard'
import { SnowToggle } from './SnowToggle'

// juanlab: la sincronizzazione con Google Drive di Stellar Optimizer passa dal suo Worker, che accetta solo
// i siti di Stellar: nel nostro sito resta spenta finché non si decide come (issue "Decisione richiesta")
const DRIVE_SYNC = false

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
        {/* juanlab: barra di navigazione in alto o laterale */}
        <NavLayoutToggle />
        {/* juanlab: tema */}
        <ThemeToggle />
      </Box>
      {DRIVE_SYNC && <DriveSyncCard />}
      <DatabaseCard isSynced={DRIVE_SYNC && !!account} />
      <LocalStorageUsageCard />
      {/* juanlab: niente "Conta le mie visite": il conteggio di Stellar non manda niente dal nostro sito */}
    </Box>
  )
}
