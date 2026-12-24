import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import {
  DataContext,
  HitModeToggle,
  ReactionToggle,
  StatDisplayComponent,
} from '@genshin-optimizer/gi/ui'
import { Box, Link, Typography, useMediaQuery } from '@mui/material'
import type { ComponentProps, ReactNode } from 'react'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { Panel, type } from '../TeamOptimize/ui'
import useCompareData from '../useCompareData'
import BonusStatsModal from './BonusStatsModal'
import CompareBtn from './CompareBtn'
import { CustomMultiTargetModal } from './CustomMultiTarget/CustomMultiTargetModal'
import { useRotationTarget } from './RotationTarget'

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
  const from = useRotationTarget()?.buffsFrom
  const data = useContext(DataContext)
  const compareData = useCompareData()
  const context = useMemo(() => ({ ...data, compareData }), [data, compareData])
  return (
    <Panel
      title={t('stats.title', 'Stats and damage')}
      info={
        from && from !== 'switches'
          ? t(
              'stats.infoTimed',
              'Against the team’s enemy, with the buffs most of this character’s hits have in the rotation.'
            )
          : t('stats.info', 'Against the team’s enemy.')
      }
      actions={
        <>
          <HitModeToggle size="small" />
          <ReactionToggle size="small" />
          <CompareBtn />
        </>
      }
    >
      <BuffsFrom />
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

/** What says which buffs the figures have, for a team without a rotation of its own */
function BuffsFrom() {
  const { t } = useTranslation('page_team')
  const { teamId } = useContext(TeamCharacterContext)
  const from = useRotationTarget()?.buffsFrom
  if (from === 'rotation') return null
  const [text, link] =
    from === 'kqm'
      ? [
          t('stats.fromKqm', 'With the buffs of the team’s KQM rotation.'),
          t('stats.openKqm', 'Open it'),
        ]
      : from === 'standard'
        ? [
            t(
              'stats.fromStandard',
              'With the buffs of a standard rotation for this team.'
            ),
            t('stats.writeOwn', 'Write its own'),
          ]
        : from === 'switches'
          ? [
              t(
                'stats.fromSwitches',
                'With the buffs set for the attacks on Team optimize.'
              ),
              t('stats.change', 'Change them'),
            ]
          : [
              t('stats.fromNone', 'With only the buffs that are always on.'),
              t('stats.write', 'Write a rotation'),
            ]
  return (
    <Typography sx={{ ...type.label, mt: -1, mb: 1.25 }}>
      {text}{' '}
      <Link
        component={RouterLink}
        to={`/teams/${teamId}/${from === 'kqm' ? 'kqm' : 'optimize'}`}
      >
        {link}
      </Link>
    </Typography>
  )
}
