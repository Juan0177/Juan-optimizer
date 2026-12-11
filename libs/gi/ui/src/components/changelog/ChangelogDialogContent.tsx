import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import {
  CardContent,
  Divider,
  IconButton,
  Link,
  Stack,
  Typography,
} from '@mui/material'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { notedReleases } from '../../changelog/full'
import { RELEASES_URL } from '../../changelog/types'
import { ReleaseNotes } from './ReleaseNotes'

export function ChangelogDialogContent({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('ui')
  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      containerProps={{ maxWidth: 'sm' }}
      aria-labelledby="changelog-title"
    >
      <CardThemed>
        <CardContent
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pb: 1,
          }}
        >
          <Typography
            variant="h6"
            component="h2"
            id="changelog-title"
            sx={{ flexGrow: 1 }}
          >
            {t('changelog.title', 'Changelog')}
          </Typography>
          <IconButton
            onClick={onClose}
            size="small"
            aria-label={t('changelog.close', 'Close')}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </CardContent>
        <Divider />
        <CardContent>
          <Stack spacing={2.5}>
            {notedReleases.map((release, i) => (
              <Fragment key={release.version}>
                {i > 0 && <Divider />}
                <ReleaseNotes release={release} />
              </Fragment>
            ))}
          </Stack>
        </CardContent>
        <Divider />
        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Link
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            variant="body2"
            underline="hover"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            {t('changelog.allReleases', 'All releases on GitHub')}
            <OpenInNewIcon sx={{ fontSize: 14 }} />
          </Link>
        </CardContent>
      </CardThemed>
    </ModalWrapper>
  )
}
