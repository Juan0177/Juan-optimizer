// juanlab: three teams for Stygian Onslaught, the results as a picture to share
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  CardImageDialog,
  renderThreeTeamsCard,
  SheetThemePicker,
  THREE_TEAMS_CARD_HEIGHT,
  THREE_TEAMS_CARD_WIDTH,
  useSheetTheme,
} from '@genshin-optimizer/gi/ui'
import IosShareRoundedIcon from '@mui/icons-material/IosShareRounded'
import { Button } from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { threeCardData } from './threeCard'
import type { ThreeOutcome, ThreeUsed } from './types'

interface Props {
  outcome: ThreeOutcome
  /** What the results were made with, not what is chosen now */
  used: ThreeUsed
  changed: boolean
}

export function ShareThreeButton(props: Props) {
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
      {open && <ShareThreeDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function ShareThreeDialog({
  outcome,
  used,
  changed,
  onClose,
}: Props & { onClose: () => void }) {
  const { t, i18n } = useTranslation([
    'juanlab',
    'charNames_gen',
    'page_team',
    'stygian',
  ])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { language } = i18n
  const [theme, setTheme] = useSheetTheme()
  const render = useMemo(() => {
    const data = threeCardData({
      t,
      language,
      database,
      gender,
      outcome,
      used,
      changed,
    })
    return () => renderThreeTeamsCard(data, theme)
  }, [t, language, database, gender, outcome, used, changed, theme])
  return (
    <CardImageDialog
      use="picture-team"
      title={t('bestTeams.card.share')}
      alt={t('bestTeams.stygian.link')}
      fileName="stygian-three-teams"
      aspectRatio={`${THREE_TEAMS_CARD_WIDTH} / ${THREE_TEAMS_CARD_HEIGHT}`}
      format="jpeg"
      render={render}
      header={<SheetThemePicker value={theme} onChange={setTheme} />}
      onClose={onClose}
    />
  )
}
