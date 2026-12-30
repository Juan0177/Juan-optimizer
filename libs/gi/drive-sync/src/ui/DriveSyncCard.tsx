import {
  CardHeaderCustom,
  CardThemed,
  ModalPresence,
} from '@genshin-optimizer/common/ui'
import { askConfirm } from '@genshin-optimizer/gi/ui'
import AddToDriveIcon from '@mui/icons-material/AddToDrive'
import CloudOutlinedIcon from '@mui/icons-material/CloudOutlined'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import LinkOffRoundedIcon from '@mui/icons-material/LinkOffRounded'
import SyncRoundedIcon from '@mui/icons-material/SyncRounded'
import {
  Alert,
  Box,
  Button,
  type ButtonProps,
  CircularProgress,
  Divider,
  Link,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isPossible } from '../possible'
import { type Shown, show, useShown } from '../shown'
import { withConnection } from './load'
import { QuestionsDialog } from './QuestionsDialog'
import { StatusIcon } from './StatusIcon'
import { type StatusName, statusOf, statusText } from './status'
import { whenText } from './text'
import { VersionsDialog } from './VersionsDialog'

/** The sync with Google Drive in the settings: what it is, how it goes, and what to do with it */
export function DriveSyncCard() {
  const { t } = useTranslation('settings')
  const titleId = useId()
  const { account, dialog } = useShown()
  const canSync = isPossible()
  useEffect(() => {
    if (canSync) void withConnection(({ begin }) => begin())
  }, [canSync])
  if (!canSync) return null
  const close = () => show({ dialog: undefined })
  return (
    <CardThemed bgt="light" component="section" aria-labelledby={titleId}>
      <CardHeaderCustom
        avatar={
          <CloudOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
        }
        title={
          <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
            {t('driveSync.title', 'Google Drive sync')}
          </Box>
        }
      />
      <Divider />
      {account ? <On email={account.email} /> : <Off />}
      <ModalPresence open={dialog === 'questions'}>
        {() => <QuestionsDialog onClose={close} />}
      </ModalPresence>
      <ModalPresence open={dialog === 'versions' && !!account}>
        {() => <VersionsDialog onClose={close} />}
      </ModalPresence>
    </CardThemed>
  )
}

const bodySx = { p: 2, display: 'flex', gap: 2 } as const
const spinner = <CircularProgress size={16} color="inherit" />

function Off() {
  const { t } = useTranslation('settings')
  const { isConnecting, signInProblem } = useShown()
  return (
    <Box
      sx={{
        ...bodySx,
        flexDirection: { xs: 'column', md: 'row' },
        alignItems: { md: 'center' },
      }}
    >
      <Box sx={{ maxWidth: 820 }}>
        <Typography>
          {t(
            'driveSync.about.what',
            'Keep your characters, gear and teams the same on all your devices.'
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t(
            'driveSync.about.where',
            'They are saved in your own Google Drive, in a hidden folder that only this site can open. It can’t see any of your other files.'
          )}{' '}
          <Link href="/privacy/" target="_blank" rel="noreferrer">
            {t('driveSync.about.privacy', 'Privacy')}
          </Link>
        </Typography>
        {signInProblem && (
          <Alert severity="warning" sx={{ mt: 1.5 }}>
            {signInText(t, signInProblem)}
          </Alert>
        )}
      </Box>
      <Button
        variant="contained"
        disabled={isConnecting}
        startIcon={isConnecting ? spinner : <AddToDriveIcon />}
        onClick={() => void withConnection(({ connect }) => connect())}
        color="info"
        sx={{ flexShrink: 0, height: 40, px: 2.5, ml: { md: 'auto' } }}
      >
        {isConnecting
          ? t('driveSync.connecting', 'Connecting…')
          : t('driveSync.connect', 'Connect Google Drive')}
      </Button>
    </Box>
  )
}

function signInText(
  t: TFunction<'settings'>,
  problem: NonNullable<Shown['signInProblem']>
) {
  switch (problem) {
    case 'denied':
      return t(
        'driveSync.signInProblem.denied',
        'Google Drive was not connected.'
      )
    case 'scope':
      return t(
        'driveSync.signInProblem.scope',
        'Google Drive was not connected: the box that lets this site keep its data there was not ticked on Google’s page.'
      )
    case 'expired':
      return t(
        'driveSync.signInProblem.expired',
        'The sign-in took too long. Please try again.'
      )
    case 'offline':
      return t(
        'driveSync.signInProblem.offline',
        'No connection. Please try again.'
      )
    case 'failed':
      return t(
        'driveSync.signInProblem.failed',
        'Google Drive could not be connected. Please try again.'
      )
  }
}

type Busy = 'delete' | 'disconnect' | 'save'

function On({ email }: { email: string }) {
  const { t, i18n } = useTranslation('settings')
  const shown = useShown()
  const status = statusOf(shown)
  const { syncedAt } = shown
  const [busy, setBusy] = useState<Busy>()
  const [hasFailed, setHasFailed] = useState(false)
  const during =
    (name: Busy | undefined, act: Parameters<typeof withConnection>[0]) =>
    async () => {
      setBusy(name)
      setHasFailed(false)
      if (!(await withConnection(act))) setHasFailed(true)
      setBusy(undefined)
    }
  const onDelete = async () => {
    if (
      await askConfirm({
        title: t(
          'driveSync.deleteAsk.title',
          'Delete the copy in Google Drive?'
        ),
        detail: t(
          'driveSync.deleteAsk.detail',
          'The earlier versions go with it, and syncing stops on all your devices. The databases on them stay as they are.'
        ),
        action: t('driveSync.deleteAsk.action', 'Delete the copy'),
        danger: true,
      })
    )
      await during('delete', ({ deleteCopy }) => deleteCopy())()
  }
  const isOff = status === 'signin'
  return (
    <Box sx={{ ...bodySx, flexDirection: 'column' }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 2,
          rowGap: 1.5,
        }}
      >
        <StatusIcon
          status={status}
          sx={{ fontSize: 28, color: status === 'ok' ? 'success.main' : '' }}
        />
        <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
          <Typography role="status" sx={{ fontWeight: 600 }}>
            {statusText(t, status)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {email}
            {!!syncedAt && ' · '}
            {!!syncedAt &&
              t('driveSync.syncedAt', {
                defaultValue: 'Last synced {{when}}',
                when: whenText(syncedAt, i18n.language),
              })}
          </Typography>
        </Box>
        <NextStep status={status} busy={busy} during={during} />
      </Box>
      {hasFailed && (
        <Alert severity="error" onClose={() => setHasFailed(false)}>
          {t('driveSync.failed', 'That didn’t work. Please try again.')}
        </Alert>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            md: 'repeat(4, minmax(0, auto))',
          },
          justifyContent: { md: 'start' },
        }}
      >
        <Action
          disabled={isOff || !!busy || shown.isSyncing}
          startIcon={shown.isSyncing ? spinner : <SyncRoundedIcon />}
          onClick={during(undefined, ({ syncNow }) => syncNow())}
        >
          {t('driveSync.syncNow', 'Sync now')}
        </Action>
        <Action
          disabled={isOff || !!busy}
          startIcon={<HistoryRoundedIcon />}
          onClick={() => show({ dialog: 'versions' })}
        >
          {t('driveSync.versions.title', 'Earlier versions')}
        </Action>
        <Action
          disabled={!!busy}
          startIcon={busy === 'disconnect' ? spinner : <LinkOffRoundedIcon />}
          onClick={during('disconnect', ({ disconnect }) => disconnect())}
        >
          {t('driveSync.disconnect', 'Disconnect')}
        </Action>
        <Action
          color="error"
          disabled={isOff || !!busy}
          startIcon={busy === 'delete' ? spinner : <DeleteOutlineRoundedIcon />}
          onClick={() => void onDelete()}
        >
          {t('driveSync.delete', 'Delete the copy')}
        </Action>
      </Box>
      <Typography variant="body2" color="text.secondary">
        {t(
          'driveSync.stays',
          'The results of Team optimize and KQM runs, filters and other settings stay on each device.'
        )}
      </Typography>
    </Box>
  )
}

/** The button for what the sync needs from the player to go on */
function NextStep({
  status,
  busy,
  during,
}: {
  status: StatusName
  busy: Busy | undefined
  during: (
    name: Busy | undefined,
    act: Parameters<typeof withConnection>[0]
  ) => () => Promise<void>
}) {
  const { t } = useTranslation('settings')
  const button = (label: string, onClick: () => void) => (
    <Button
      variant="contained"
      color="info"
      disabled={!!busy}
      startIcon={busy === 'save' && spinner}
      onClick={onClick}
      sx={{ height: 36, px: 2.5 }}
    >
      {label}
    </Button>
  )
  switch (status) {
    case 'signin':
      return button(
        t('driveSync.signIn', 'Sign in'),
        during(undefined, ({ connect }) => connect())
      )
    case 'gone':
      return button(
        t('driveSync.saveAgain', 'Save it again'),
        during('save', ({ saveAgain }) => saveAgain())
      )
    case 'newer':
      return button(t('driveSync.reload', 'Reload'), () =>
        window.location.reload()
      )
    case 'questions':
      return button(t('driveSync.choose', 'Choose'), () =>
        show({ dialog: 'questions' })
      )
    default:
      return null
  }
}

function Action({ sx, ...props }: ButtonProps) {
  return (
    <Button
      variant="outlined"
      color="inherit"
      {...props}
      // (some languages need two lines for it on a phone)
      sx={{
        minHeight: 36,
        px: 1.5,
        py: 0.5,
        minWidth: 0,
        lineHeight: 1.25,
        ...sx,
      }}
    />
  )
}
