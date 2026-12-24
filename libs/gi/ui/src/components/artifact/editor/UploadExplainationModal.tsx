import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, IconButton, Link, Typography } from '@mui/material'
import { useId } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import bag from './bag.jpg'

/** How to read artifacts from screenshots of the game */
export function UploadExplainationModal({
  modalShow,
  hide,
}: {
  modalShow: boolean
  hide: () => void
}) {
  const { t } = useTranslation(['artifact', 'ui'])
  const titleId = useId()
  return (
    <ModalWrapper
      open={modalShow}
      onClose={hide}
      aria-labelledby={titleId}
      containerProps={{ maxWidth: 'sm' }}
    >
      <CardThemed
        sx={{
          p: { xs: 1.5, sm: 2.5 },
          display: 'grid',
          gap: 1.5,
          fontSize: 14,
          lineHeight: 1.6,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography
            id={titleId}
            component="h2"
            sx={{ flexGrow: 1, fontSize: 17, fontWeight: 650 }}
          >
            {t('editor.scanHelp.title', 'Scan artifacts from screenshots')}
          </Typography>
          <IconButton onClick={hide} aria-label={t('ui:close', 'Close')}>
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box
          component="img"
          src={bag}
          alt=""
          sx={{
            display: 'block',
            width: '100%',
            aspectRatio: '1200 / 643',
            borderRadius: 1,
          }}
        />
        <Box component="ol" sx={{ m: 0, pl: 2.5, display: 'grid', gap: 0.75 }}>
          <li>
            {t(
              'editor.scanHelp.pick',
              'In the game, set to English, open your bag on the artifacts and select one.'
            )}
          </li>
          <li>
            {t(
              'editor.scanHelp.shoot',
              'Take a screenshot of the whole game, or at least of the artifact’s card. On Windows, Alt + Print Screen copies the window.'
            )}
          </li>
          <li>
            {t(
              'editor.scanHelp.add',
              'Paste it in the editor with Ctrl + V, or upload the file. Of several files, each one fills the editor after the one before it is added.'
            )}
          </li>
          <li>
            {t(
              'editor.scanHelp.check',
              'Compare the values before you add the artifact: a scan can misread one.'
            )}
          </li>
        </Box>
        <Box component="p" sx={{ m: 0, color: 'text.secondary' }}>
          <Trans
            t={t}
            i18nKey="editor.scanHelp.scanners"
            defaults="For a whole inventory, use one of the <scanners>scanners</scanners>."
            components={{
              scanners: (
                <Link component={RouterLink} to="/scanner" color="inherit" />
              ),
            }}
          />
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}
