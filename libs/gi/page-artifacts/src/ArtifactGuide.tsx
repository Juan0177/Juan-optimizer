import { lazyPart, useBoolState } from '@genshin-optimizer/common/react-util'
import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { initialFilterOption } from '@genshin-optimizer/gi/schema'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import { Box, Button, IconButton, Skeleton, Typography } from '@mui/material'
import { Suspense, useId } from 'react'
import { useTranslation } from 'react-i18next'

const ArtifactInfoDisplay = lazyPart(() =>
  import('./InfoDisplay/index.js').then((m) => ({
    default: m.ArtifactInfoDisplay,
  }))
)

/** What the page's figures mean, and how to find artifacts to feed */
export function ArtifactGuideButton() {
  const { t } = useTranslation(['artifact', 'ui'])
  const database = useDatabase()
  const [open, onOpen, onClose] = useBoolState()
  const titleId = useId()
  const showFodder = () => {
    database.displayArtifact.set({
      filterOption: {
        ...initialFilterOption(),
        levelHigh: 8,
        locked: ['unlocked'],
        showEquipped: false,
      },
      effFilter: allSubstatKeys.filter(
        (key) => !['hp', 'def', 'enerRech_'].includes(key)
      ),
      sortType: 'mefficiency',
      ascending: true,
    })
    onClose()
  }
  return (
    <>
      <Button
        variant="outlined"
        color="inherit"
        startIcon={<HelpOutlineIcon />}
        onClick={onOpen}
        aria-label={t('header.guide')}
        // (a phone: its icon alone, so the page's buttons stay on one row)
        sx={{
          minWidth: 0,
          px: { xs: 1, sm: 2 },
          '& .MuiButton-startIcon': {
            ml: { xs: 0, sm: '-4px' },
            mr: { xs: 0, sm: 1 },
          },
        }}
      >
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          {t('header.guide')}
        </Box>
      </Button>
      <ModalWrapper
        containerProps={{ maxWidth: 'md' }}
        open={open}
        onClose={onClose}
        aria-labelledby={titleId}
      >
        <CardThemed sx={{ px: { xs: 1.5, sm: 3 }, pt: 1.5, pb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Typography
              id={titleId}
              component="h2"
              variant="h6"
              sx={{ flexGrow: 1 }}
            >
              {t('info.heading', 'Artifact guide')}
            </Typography>
            <IconButton
              onClick={onClose}
              aria-label={t('ui:close')}
              sx={{ mr: -1 }}
            >
              <CloseRoundedIcon />
            </IconButton>
          </Box>
          <Suspense fallback={<Skeleton variant="rounded" height={600} />}>
            <ArtifactInfoDisplay onShowExample={showFodder} />
          </Suspense>
        </CardThemed>
      </ModalWrapper>
    </>
  )
}
