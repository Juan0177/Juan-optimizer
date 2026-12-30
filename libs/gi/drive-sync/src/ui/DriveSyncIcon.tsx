import { IconButton, Tooltip } from '@mui/material'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useShown } from '../shown'
import { StatusIcon } from './StatusIcon'
import { statusOf, statusText } from './status'

/** The sync's state in the site's bar, only where it is on; it leads to the sync's settings */
export function DriveSyncIcon() {
  const { account } = useShown()
  return account ? (
    <Suspense fallback={null}>
      <Icon />
    </Suspense>
  ) : null
}

function Icon() {
  const { t } = useTranslation('settings')
  const status = statusOf(useShown())
  const label = `${t('driveSync.title', 'Google Drive sync')}: ${statusText(t, status)}`
  return (
    <Tooltip title={label}>
      <IconButton
        component={Link}
        to="/setting"
        aria-label={label}
        sx={{ flexShrink: 0, color: 'text.secondary' }}
      >
        <StatusIcon status={status} sx={{ fontSize: 20 }} />
      </IconButton>
    </Tooltip>
  )
}
