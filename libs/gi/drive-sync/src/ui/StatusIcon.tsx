import CloudDoneRoundedIcon from '@mui/icons-material/CloudDoneRounded'
import CloudOffRoundedIcon from '@mui/icons-material/CloudOffRounded'
import CloudSyncRoundedIcon from '@mui/icons-material/CloudSyncRounded'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import type { SvgIconProps } from '@mui/material'
import type { StatusName } from './status'
import { needsPlayer } from './status'

export function StatusIcon({
  status,
  ...props
}: SvgIconProps & { status: StatusName }) {
  if (needsPlayer(status))
    return <ErrorOutlineRoundedIcon color="warning" {...props} />
  if (status === 'syncing' || status === 'waiting')
    return <CloudSyncRoundedIcon {...props} />
  return status === 'ok' ? (
    <CloudDoneRoundedIcon {...props} />
  ) : (
    <CloudOffRoundedIcon {...props} />
  )
}
