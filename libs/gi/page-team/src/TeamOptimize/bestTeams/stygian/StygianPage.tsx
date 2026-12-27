// juanlab: three teams for Stygian Onslaught, their page: the season's bosses, the choices, the search, saving the teams
import { InfoTooltipInline, PageHeader } from '@genshin-optimizer/common/ui'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossTitle } from '@genshin-optimizer/gi/ui'
import { Box, Skeleton } from '@mui/material'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { characterName } from '../characterName'
import {
  DataChanged,
  keepingCurrent,
  keptOne,
  saveKeepingResult,
} from '../keptResult'
import { usePrefs } from '../useChoice'
import { ExplainedTag } from './HpOverDpsTag'
import { StygianTeams } from './StygianTeams'
import type { ThreeOutcome } from './types'
import { NO_TEAM, threeMade, useThreeTeams } from './useThreeTeams'

/** `/stygian`, on the user's database */
export default function StygianPage() {
  // (saving names the teams after the bosses)
  const { t, i18n } = useTranslation([
    'juanlab',
    'charNames_gen',
    'page_team',
    'stygian',
  ])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const navigate = useNavigate()
  return (
    <StygianContent
      onSave={async (outcome) => {
        const { saveThreeTeams } = await import('./saveThree.js')
        return saveThreeTeams(database, outcome, {
          nameOf: (boss, row) =>
            `${stygianBossTitle(t, boss.id).name}: ${row.members
              .map((k) => characterName(t, k, gender))
              .join(', ')}`,
          i18n,
          gender,
        })
      }}
      // (the tab that shows its DPS)
      onOpenTeam={(id) => navigate(`/teams/${id}/optimize`)}
    />
  )
}

export function StygianContent({
  onSave,
  onOpenTeam,
}: {
  /** Saves the teams of the outcome shown: gives their ids; without it there is no Save */
  onSave?: (outcome: ThreeOutcome) => Promise<string[]>
  /** Opens a saved team */
  onOpenTeam?: (teamId: string) => void
}) {
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const stored = usePrefs()
  const search = useThreeTeams()
  const { state, markChanged } = search
  /** Results that were current before a save still are after: it is no change to them */
  const save = async (outcome: ThreeOutcome) => {
    if (!onSave || state.kind !== 'done') throw new Error('No results to save.')
    const one = keptOne(database)
    try {
      return await saveKeepingResult(
        database,
        NO_TEAM,
        false,
        i18n.language,
        state.made,
        () =>
          keepingCurrent(
            database,
            [
              ...(one ? [one] : []),
              ...threeMade(database, i18n.language).map((made) => ({
                made,
                teamId: NO_TEAM,
              })),
            ],
            () => onSave(outcome)
          )
      )
    } catch (e) {
      if (e instanceof DataChanged) markChanged()
      throw e
    }
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <PageHeader
        title={
          <>
            {t('bestTeams.stygian.mode')}
            <Box component="span" sx={{ alignSelf: 'center', display: 'flex' }}>
              <ExplainedTag
                label={t('bestTeams.stygian.experimental')}
                tip={t('bestTeams.stygian.experimentalTip')}
              />
            </Box>
            <Box component="span" sx={{ alignSelf: 'center', display: 'flex' }}>
              <InfoTooltipInline title={t('bestTeams.stygian.titleTip')} />
            </Box>
          </>
        }
      />
      {/* (its texts may still be loading: the title must not go) */}
      <Suspense fallback={<Skeleton variant="rounded" height={260} />}>
        <StygianTeams
          stored={stored}
          search={search}
          onSave={onSave && save}
          onOpenTeam={onOpenTeam}
        />
      </Suspense>
    </Box>
  )
}
