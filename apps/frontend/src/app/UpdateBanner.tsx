import { Toast } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import NewReleasesRoundedIcon from '@mui/icons-material/NewReleasesRounded'
import { Button } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  applyUpdate,
  newerBuild,
  newerVersion,
  onNewerBuild,
} from './updateCheck'

/**
 * "A newer version is published": shown when the live site moved on while this page was open (or
 * opened from the offline cache). Reload when it suits you; nothing in progress is cut short.
 */
export function UpdateBanner() {
  const { t } = useTranslation('ui')
  const [newer, setNewer] = useState(newerBuild())
  const [version, setVersion] = useState(newerVersion())
  useEffect(
    () =>
      onNewerBuild(() => {
        setNewer(newerBuild())
        setVersion(newerVersion())
      }),
    []
  )
  // (closed: until a newer build than this one)
  const [closed, setClosed] = useState<string>()
  // (the new version taking over before the reload: a moment)
  const [reloading, setReloading] = useState(false)
  return (
    <Toast
      open={!!newer && newer !== closed}
      onClose={() => setClosed(newer)}
      tone="info"
      icon={<NewReleasesRoundedIcon />}
      message={
        version
          ? t('update.version', {
              defaultValue: 'Juan-optimizer v{{version}} is out.',
              version,
            })
          : t('update.newer', 'A newer version of Juan-optimizer is published.')
      }
      actions={
        <Button
          size="small"
          variant="contained"
          color="secondary"
          disabled={reloading}
          onClick={() => {
            countUse('update')
            setReloading(true)
            void applyUpdate().finally(() =>
              setTimeout(() => setReloading(false), 2000)
            )
          }}
        >
          {reloading
            ? t('update.reloading', 'Reloading…')
            : t('update.reload', 'Reload')}
        </Button>
      }
    />
  )
}
