import '@genshin-optimizer/gi/i18n'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded'
import { Button, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { NoticePage } from './NoticePage'

/**
 * The browser's database (IndexedDB), which holds the data, would not open, or not yet. Shown
 * instead of the app, which would otherwise start empty, as if the data were gone.
 */
export default function StorageError({
  error,
  isWaiting = false,
}: {
  error: unknown
  isWaiting?: boolean
}) {
  const { t } = useTranslation('page_newTab')
  return (
    <NoticePage
      title={
        isWaiting
          ? t(
              'storageError.slowTitle',
              'Opening your data takes longer than usual'
            )
          : t('storageError.title', 'Your data could not be opened')
      }
      body={
        <Tooltip
          title={error instanceof Error ? error.message : String(error)}
          placement="bottom-start"
        >
          <span>
            {isWaiting
              ? t(
                  'storageError.slowBody',
                  'Your data are saved in this browser. The site starts as soon as they open.'
                )
              : t(
                  'storageError.body',
                  "The browser's database did not open. Your data stay saved in this browser."
                )}
          </span>
        </Tooltip>
      }
      actions={
        <Button
          variant="contained"
          sx={giCtaSx}
          startIcon={<RefreshRoundedIcon />}
          onClick={() => window.location.reload()}
        >
          {t('storageError.reload', 'Reload')}
        </Button>
      }
    />
  )
}
