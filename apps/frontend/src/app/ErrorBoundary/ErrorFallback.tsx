import { clearAppStorage } from '@genshin-optimizer/common/database'
import { CardThemed, Fold } from '@genshin-optimizer/common/ui'
import { forgetSync } from '@genshin-optimizer/gi/drive-sync'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import {
  askConfirm,
  ConfirmHost,
  currentRelease,
  DatabaseCard,
} from '@genshin-optimizer/gi/ui'
import { isCounted, setCounted } from '@genshin-optimizer/gi/usage'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteForeverRoundedIcon from '@mui/icons-material/DeleteForeverRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import HomeRoundedIcon from '@mui/icons-material/HomeRounded'
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded'
import { Box, Button, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoticePage, noticePadding } from '../NoticePage'
import { applyUpdate, currentBuild, newerBuild } from '../updateCheck'
import { CrashReport } from './CrashReport'

export function ErrorFallback({
  error,
  componentStack,
}: {
  error: Error
  componentStack?: string
}) {
  const { t } = useTranslation('page_error')
  // an error from old code (served by the offline cache): the fix may be live
  const update = !!newerBuild()
  const deleteAll = async () => {
    if (
      !(await askConfirm({
        title: t('confirmNuke'),
        detail: t(
          'crash.deleteDetail',
          'All databases and this browser’s settings go. Download the databases first to keep a copy.'
        ),
        action: t('nuke'),
        danger: true,
      }))
    )
      return
    await forgetSync().catch(console.error)
    // the data (IndexedDB, saved before going on) and this device's settings (localStorage)
    await clearAppStorage().catch(console.error)
    const counted = isCounted()
    localStorage.clear()
    // (a "no" to being counted stays one)
    if (!counted) setCounted(false)
    window.location.reload()
  }
  return (
    <NoticePage
      title={t('title')}
      body={
        update
          ? t(
              'crash.update',
              'A newer version is out, which may already fix this. Your data stays saved in this browser.'
            )
          : t(
              'crash.body',
              'Reload the page to go on. Your data stays saved in this browser.'
            )
      }
      actions={
        <>
          <Button
            variant="contained"
            sx={giCtaSx}
            startIcon={<RefreshRoundedIcon />}
            onClick={() =>
              update ? void applyUpdate() : window.location.reload()
            }
          >
            {update
              ? t('crash.updateButton', 'Update and reload')
              : t('refresh')}
          </Button>
          {/* (a page that crashes each time it opens would keep the player out) */}
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<HomeRoundedIcon />}
            onClick={() => {
              window.location.hash = '#/'
              window.location.reload()
            }}
          >
            {t('crash.home', 'Open the homepage')}
          </Button>
        </>
      }
    >
      <CardThemed sx={{ p: noticePadding }}>
        <CrashReport
          crash={{
            name: error.name,
            message: error.message,
            stack: error.stack?.slice(0, 4000),
            componentStack,
          }}
        />
        <ErrorDetails error={error} componentStack={componentStack} />
      </CardThemed>
      <CardThemed sx={{ p: noticePadding }}>
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
          {t('crash.again', 'If it keeps happening')}
        </Typography>
        <Box
          component="ul"
          sx={{
            mt: 0.75,
            mb: 2.5,
            pl: 2.5,
            fontSize: 14,
            lineHeight: 1.6,
            color: 'text.secondary',
          }}
        >
          <li>{t('fixes.2')}</li>
          <li>{t('fixes.3')}</li>
        </Box>
        <DatabaseCard readOnly />
        <Button
          color="error"
          startIcon={<DeleteForeverRoundedIcon />}
          onClick={() => void deleteAll()}
          sx={{ mt: 1.5 }}
        >
          {t('nuke')}
        </Button>
      </CardThemed>
      <ConfirmHost />
    </NoticePage>
  )
}

/** What a developer needs to know of the error, to read or to copy */
function ErrorDetails({
  error,
  componentStack,
}: {
  error: Error
  componentStack?: string
}) {
  const { t } = useTranslation('page_error')
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(id)
  }, [copied])
  const { host, pathname, hash } = window.location
  const text = [
    `Page: ${host}${pathname}${hash.replace(/\?.*$/, '')}`,
    `Version: v${currentRelease.version} (build ${currentBuild})`,
    `${error.name}: ${error.message}`,
    error.stack && `\nStack: ${error.stack}`,
    componentStack && `\nComponents: ${componentStack}`,
  ]
    .filter(Boolean)
    .join('\n')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch (e) {
      console.error(e)
    }
  }
  return (
    <Box sx={{ mt: 1 }}>
      <Box sx={{ display: 'flex', gap: 0.75 }}>
        <Button
          size="small"
          color="inherit"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          endIcon={
            <ExpandMoreRoundedIcon
              sx={{
                transform: open ? 'rotate(180deg)' : 'none',
                transition: 'transform 180ms',
              }}
            />
          }
        >
          {t('crash.details', 'Error details')}
        </Button>
        <Button
          size="small"
          color="inherit"
          startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
          onClick={() => void copy()}
        >
          {copied ? t('crash.copied', 'Copied') : t('crash.copy', 'Copy')}
        </Button>
      </Box>
      <Fold in={open} unmountOnExit>
        <Box
          component="pre"
          tabIndex={0}
          sx={{
            m: 0,
            mt: 1,
            p: 1.5,
            maxHeight: 260,
            overflow: 'auto',
            borderRadius: 1,
            bgcolor: giTokens.panelDark,
            fontSize: 12,
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {text}
        </Box>
      </Fold>
    </Box>
  )
}
