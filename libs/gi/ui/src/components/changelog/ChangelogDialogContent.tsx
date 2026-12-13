import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import {
  Button,
  CardContent,
  CircularProgress,
  Divider,
  IconButton,
  Link,
  Stack,
  Typography,
} from '@mui/material'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { firstPage, loadPage, pageCount } from '../../changelog/pages'
import { RELEASES_URL, type Release } from '../../changelog/types'
import { ReleaseNotes } from './ReleaseNotes'

export function ChangelogDialogContent({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('ui')
  // the newest releases first; each older page is downloaded when the reader scrolls near the end
  const [releases, setReleases] = useState<readonly Release[]>(firstPage)
  const [loaded, setLoaded] = useState(1)
  const [loading, setLoading] = useState(false)
  const more = loaded < pageCount
  const loadMore = useCallback(() => {
    if (loading || loaded >= pageCount) return
    setLoading(true)
    loadPage(loaded).then(
      (page) => {
        setReleases((shown) => [...shown, ...page])
        setLoaded((n) => n + 1)
        setLoading(false)
      },
      () => setLoading(false)
    )
  }, [loading, loaded])
  // (a callback ref: the modal's portal mounts the button after this component's first effects)
  const [end, setEnd] = useState<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!end || !more || !open) return
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && loadMore(),
      { rootMargin: '400px 0px' }
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [end, more, open, loadMore])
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
            {releases.map((release, i) => (
              <Fragment key={release.version}>
                {i > 0 && <Divider />}
                <ReleaseNotes release={release} />
              </Fragment>
            ))}
            {more && (
              <Button
                ref={setEnd}
                onClick={loadMore}
                disabled={loading}
                size="small"
                sx={{ alignSelf: 'center' }}
              >
                {loading ? (
                  <CircularProgress size={16} />
                ) : (
                  t('changelog.older', 'Show older releases')
                )}
              </Button>
            )}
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
