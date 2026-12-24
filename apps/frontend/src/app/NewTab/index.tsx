import '@genshin-optimizer/gi/i18n'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded'
import { Button } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { NoticePage } from '../NoticePage'

/** Another version of the site is open in another tab, and this one's data are no longer the latest */
export default function NewTab() {
  const { t } = useTranslation('page_newTab')
  return (
    <NoticePage
      title={t('title')}
      body={t(
        'otherVersion',
        'It runs another version of the site there, so this tab stopped saving. What you changed here so far is saved: reload to go on in this tab.'
      )}
      actions={
        <Button
          variant="contained"
          sx={giCtaSx}
          startIcon={<RefreshRoundedIcon />}
          onClick={() => window.location.reload()}
        >
          {t('refresh')}
        </Button>
      }
    />
  )
}
