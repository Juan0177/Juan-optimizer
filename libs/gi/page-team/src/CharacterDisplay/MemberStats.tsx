import {
  DataContext,
  HitModeToggle,
  ReactionToggle,
  StatDisplayComponent,
} from '@genshin-optimizer/gi/ui'
import { Box, useMediaQuery } from '@mui/material'
import type { ComponentProps, ReactNode } from 'react'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BuffsFrom } from '../Buffs/BuffsFrom'
import { Panel } from '../TeamOptimize/ui'
import useCompareData from '../useCompareData'
import BonusStatsModal from './BonusStatsModal'
import CompareBtn from './CompareBtn'
import { CustomMultiTargetModal } from './CustomMultiTarget/CustomMultiTargetModal'

/** A member's stats and damage under `children` (its gear) */
export function MemberStats({ children }: { children?: ReactNode }) {
  const wide = useMediaQuery('(min-width: 1400px)')
  const extraWide = useMediaQuery('(min-width: 1900px)')
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        minWidth: 0,
      }}
    >
      {children}
      <StatsPanel
        columns={extraWide ? 5 : wide ? 4 : { xs: 1, sm: 2, md: 3 }}
      />
    </Box>
  )
}

/** The open member's stats and damage, and how the hits are counted */
export function StatsPanel({
  columns,
}: {
  columns: ComponentProps<typeof StatDisplayComponent>['columns']
}) {
  const { t } = useTranslation('page_team')
  const data = useContext(DataContext)
  const compareData = useCompareData()
  const context = useMemo(() => ({ ...data, compareData }), [data, compareData])
  return (
    <Panel
      title={t('stats.title', 'Stats and damage')}
      info={t('stats.info', 'Against the team’s enemy.')}
      actions={
        <>
          <HitModeToggle size="small" />
          <ReactionToggle size="small" />
          <CompareBtn />
        </>
      }
    >
      <BuffsFrom sx={{ mt: -1, mb: 1.25 }} />
      <DataContext.Provider value={context}>
        <StatDisplayComponent
          columns={columns}
          BonusStatEditor={BonusStatsModal}
          CustomMTargetEditor={CustomMultiTargetModal}
        />
      </DataContext.Provider>
    </Panel>
  )
}
