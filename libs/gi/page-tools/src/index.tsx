import { PageHeader } from '@genshin-optimizer/common/ui'
import { Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import EXPCalc from './EXPCalc'
import ResinCounter from './ResinCounter'
import TeyvatTime from './TeyvatTime'

export default function PageTools() {
  const { t } = useTranslation('ui')
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 1 }}>
      <PageHeader title={t('tabs.tools')} />
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'repeat(2, minmax(0, 1fr))',
          },
          alignItems: 'start',
        }}
      >
        <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0 }}>
          <TeyvatTime />
          <ResinCounter />
        </Box>
        <EXPCalc />
      </Box>
    </Box>
  )
}
