import {
  DBCachedStorage,
  getAppStorage,
} from '@genshin-optimizer/common/database'
import { Toast } from '@genshin-optimizer/gi/ui'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import { Tooltip } from '@mui/material'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

const noop = () => () => undefined

/**
 * Shown while the data cannot be saved (the browser's database refused a save: it is tried again
 * until it works). Leaving the page meanwhile asks first: the changes not saved would be lost.
 */
export function SaveErrorNotice() {
  const { t } = useTranslation('common')
  const storage = getAppStorage()
  const cached = storage instanceof DBCachedStorage ? storage : undefined
  const error = useSyncExternalStore(
    cached ? (onChange) => cached.follow(onChange) : noop,
    () => cached?.error
  )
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
    <Toast
      open={!closed}
      onClose={() => setClosed(true)}
      tone="error"
      icon={<ErrorOutlineRoundedIcon />}
      message={
        <Tooltip
          title={error instanceof Error ? error.message : String(error)}
          placement="top"
        >
          <span>
            {t('storage.notSaved', 'Changes not saved yet: retrying')}
          </span>
        </Tooltip>
      }
    />
  )
}
