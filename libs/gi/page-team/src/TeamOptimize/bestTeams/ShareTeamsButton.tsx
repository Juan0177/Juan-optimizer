// juanlab: find the best teams, the results as a picture to share
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  BEST_TEAMS_CARD_HEIGHT,
  BEST_TEAMS_CARD_WIDTH,
  CardImageDialog,
  renderBestTeamsCard,
  SheetThemePicker,
  safeName,
  useSheetTheme,
} from '@genshin-optimizer/gi/ui'
import IosShareRoundedIcon from '@mui/icons-material/IosShareRounded'
import { Button } from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { characterName } from './characterName'
import type { BestTeamsOutcome } from './search'
import { teamsCardData } from './teamsCard'
import type { SearchUsed } from './useBestTeams'

interface Props {
  outcome: BestTeamsOutcome
  /** What the results were made with, not what is chosen now */
  used: SearchUsed
  changed: boolean
  openTeamId: string
  kqm: boolean
}

export function ShareTeamsButton(props: Props) {
  const { t } = useTranslation('juanlab')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="small"
        color="inherit"
        startIcon={<IosShareRoundedIcon />}
        onClick={() => setOpen(true)}
      >
        {t('bestTeams.card.share')}
      </Button>
      {open && <ShareTeamsDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function ShareTeamsDialog({
  outcome,
  used,
  changed,
  openTeamId,
  kqm,
  onClose,
}: Props & { onClose: () => void }) {
  const { t, i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const { t: tPage } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { language } = i18n
  const [theme, setTheme] = useSheetTheme()
  const render = useMemo(() => {
    const data = teamsCardData({
      t,
      tPage,
      language,
      database,
      gender,
      openTeamId,
      kqm,
      outcome,
      used,
      changed,
    })
    return () => renderBestTeamsCard(data, theme)
  }, [
    theme,
    t,
    tPage,
    language,
    database,
    gender,
    openTeamId,
    kqm,
    outcome,
    used,
    changed,
  ])
  return (
    <CardImageDialog
      use="picture-team"
      title={t('bestTeams.card.share')}
      alt={t('bestTeams.card.alt', {
        name: characterName(t, used.main, gender),
      })}
      fileName={`${safeName(used.main)}-top-team`}
      aspectRatio={`${BEST_TEAMS_CARD_WIDTH} / ${BEST_TEAMS_CARD_HEIGHT}`}
      format="jpeg"
      render={render}
      header={<SheetThemePicker value={theme} onChange={setTheme} />}
      onClose={onClose}
    />
  )
}
