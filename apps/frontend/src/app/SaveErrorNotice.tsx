import {
  DBCachedStorage,
  getAppStorage,
  getAppStorageKind,
} from '@genshin-optimizer/common/database'
import { Toast } from '@genshin-optimizer/gi/ui'
import { reportProblem } from '@genshin-optimizer/gi/usage'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import { Tooltip } from '@mui/material'
import { Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { DISK_FULL, isDiskFull } from './diskFull'

const noop = () => () => undefined

/** Shown when the browser keeps nothing for the site: what is done here ends with the page */
export function StorageBlockedNotice() {
  const [closed, setClosed] = useState(false)
  if (!globalThis.__GO_STORAGE_BLOCKED__ || getAppStorageKind() === 'indexeddb')
    return null
  return (
    <Suspense fallback={null}>
      <StorageBlockedToast open={!closed} onClose={() => setClosed(true)} />
    </Suspense>
  )
}

function StorageBlockedToast(props: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation('common')
  return (
    <Toast
      {...props}
      tone="error"
      icon={<ErrorOutlineRoundedIcon />}
      message={t(
        'storage.blocked',
        'This browser blocks saved data for this site: everything is lost when you close the page. To keep it, allow cookies for this site in the browser’s settings.'
      )}
    />
  )
}

/**
 * Shown while the data cannot be saved (the browser's database refused a save: it is tried again
 * until it works). Leaving the page meanwhile asks first: the changes not saved would be lost.
 */
export function SaveErrorNotice() {
  const storage = getAppStorage()
  const cached = storage instanceof DBCachedStorage ? storage : undefined
  const error = useSyncExternalStore(
    cached ? (onChange) => cached.follow(onChange) : noop,
    () => cached?.error
  )
  // (the saves tried after it fail with other errors: the browser closed its database)
  const [isFull, setIsFull] = useState(false)
  if (error ? !isFull && isDiskFull(error) : isFull) setIsFull(!isFull)
  const problem = isFull ? DISK_FULL : error
  useEffect(() => {
    if (problem) reportProblem('storage', problem)
  }, [problem])
  useEffect(() => {
    if (!error) return
    const warn = (event: BeforeUnloadEvent) => {
      if (!cached?.unsaved) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [error, cached])
  // (closed: until a save works and one fails again, not at each retry; the page still asks
  // before it is left)
  const [closed, setClosed] = useState(false)
  if (!error) {
    if (closed) setClosed(false)
    return null
  }
  return (
    <Suspense fallback={null}>
      <SaveErrorToast
        error={error}
        isFull={isFull}
        open={!closed}
        onClose={() => setClosed(true)}
      />
    </Suspense>
  )
}

function SaveErrorToast({
  error,
  isFull,
  open,
  onClose,
}: {
  error: unknown
  isFull: boolean
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('common')
  return (
    <Toast
      open={open}
      onClose={onClose}
      tone="error"
      icon={<ErrorOutlineRoundedIcon />}
      message={
        <Tooltip
          title={error instanceof Error ? error.message : String(error)}
          placement="top"
        >
          <span>
            {isFull
              ? t(
                  'storage.diskFull',
                  'Your device is out of space, so changes are not being saved. Free up some space and they will be saved.'
                )
              : t('storage.notSaved', 'Changes not saved yet: retrying')}
          </span>
        </Tooltip>
      }
    />
  )
}
