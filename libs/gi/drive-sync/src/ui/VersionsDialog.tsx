import {
  CardHeaderCustom,
  CardThemed,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import { askConfirm } from '@genshin-optimizer/gi/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Typography,
} from '@mui/material'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EarlierVersion } from '../connection'
import { SLOTS } from '../versions'
import { loadConnection, withConnection } from './load'
import { countsText, whenText } from './text'

/** What Drive still has of each database, to go back to */
export function VersionsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(['settings', 'ui'])
  const titleId = useId()
  const [versions, setVersions] = useState<EarlierVersion[]>()
  const [problem, setProblem] = useState<'load' | 'restore'>()
  const [restoring, setRestoring] = useState<string>()
  useEffect(() => {
    let isClosed = false
    loadConnection()
      .then(({ earlierVersions }) => earlierVersions())
      .then(
        (all) => isClosed || setVersions(all),
        (error: unknown) => {
          console.error(error)
          if (!isClosed) setProblem('load')
        }
      )
    return () => {
      isClosed = true
    }
  }, [])
  const onRestore = async (version: EarlierVersion) => {
    const isSure = await askConfirm({
      title: t('driveSync.versions.ask.title', 'Go back to this version?'),
      detail: t(
        'driveSync.versions.ask.detail',
        'It takes the place of what you have now, on all your devices. What you have now stays here as an earlier version.'
      ),
      action: t('driveSync.versions.restore', 'Restore'),
    })
    if (!isSure) return
    setRestoring(version.id)
    setProblem(undefined)
    const isDone = await withConnection(({ goBackTo }) => goBackTo(version))
    setRestoring(undefined)
    if (isDone) onClose()
    else setProblem('restore')
  }
  const slots = SLOTS.filter((slot) =>
    versions?.some((version) => version.slot === slot)
  )
  return (
    <ModalWrapper
      open
      onClose={restoring ? undefined : onClose}
      containerProps={{ maxWidth: 'md' }}
      aria-labelledby={titleId}
    >
      <CardThemed>
        <CardHeaderCustom
          title={
            <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
              {t('driveSync.versions.title', 'Earlier versions')}
            </Box>
          }
          action={
            <IconButton
              aria-label={t('ui:close', 'Close')}
              disabled={!!restoring}
              onClick={onClose}
            >
              <CloseRoundedIcon />
            </IconButton>
          }
        />
        <Divider />
        <Box sx={{ p: { xs: 1.5, sm: 2 }, display: 'grid', gap: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {t(
              'driveSync.versions.about',
              'The latest ones are kept, and one for each day of the last two weeks. What another version took the place of stays for 30 days.'
            )}
          </Typography>
          {problem && (
            <Alert severity="error">
              {problem === 'load'
                ? t(
                    'driveSync.versions.notLoaded',
                    'Google Drive didn’t answer. Please try again.'
                  )
                : t('driveSync.failed', 'That didn’t work. Please try again.')}
            </Alert>
          )}
          {!versions && !problem && (
            <CircularProgress sx={{ justifySelf: 'center', my: 4 }} />
          )}
          {slots.map((slot) => (
            <Versions
              key={slot}
              title={
                slots.length > 1
                  ? `${t('DatabaseCard.title')} ${slot}`
                  : undefined
              }
              versions={versions!.filter((version) => version.slot === slot)}
              restoring={restoring}
              onRestore={(version) => void onRestore(version)}
            />
          ))}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

function Versions({
  title,
  versions,
  restoring,
  onRestore,
}: {
  title?: string
  versions: readonly EarlierVersion[]
  restoring: string | undefined
  onRestore: (version: EarlierVersion) => void
}) {
  const { t, i18n } = useTranslation('settings')
  const current = versions.find(({ isAside }) => !isAside)
  return (
    <Box component="section">
      {title && (
        <Typography component="h3" sx={{ fontWeight: 600, mb: 1 }}>
          {title}
        </Typography>
      )}
      <CardThemed bgt="light" component="ul" sx={{ m: 0, p: 0 }}>
        {versions.map((version) => (
          <Box
            component="li"
            key={version.id}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: 1.5,
              py: 1,
              '& + li': { borderTop: 1, borderColor: 'divider' },
            }}
          >
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 600 }}>
                {whenText(version.at, i18n.language)}
                <Box
                  component="span"
                  sx={{ ml: 1, fontWeight: 400, color: 'text.secondary' }}
                >
                  {version.isOwn
                    ? t('driveSync.versions.here', 'this device')
                    : version.device}
                </Box>
                {version.isAside && (
                  <Chip
                    size="small"
                    label={t('driveSync.versions.aside', 'Set aside')}
                    sx={{ ml: 1 }}
                  />
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {version.name} · {countsText(t, version.counts)}
              </Typography>
            </Box>
            {version === current ? (
              <Chip
                size="small"
                color="success"
                label={t('driveSync.versions.current', 'Current')}
              />
            ) : (
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                disabled={!!restoring}
                startIcon={
                  restoring === version.id && (
                    <CircularProgress size={14} color="inherit" />
                  )
                }
                onClick={() => onRestore(version)}
                sx={{ flexShrink: 0 }}
              >
                {t('driveSync.versions.restore', 'Restore')}
              </Button>
            )}
          </Box>
        ))}
      </CardThemed>
    </Box>
  )
}
