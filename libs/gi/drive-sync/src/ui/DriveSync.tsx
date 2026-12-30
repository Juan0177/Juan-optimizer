import { Toast } from '@genshin-optimizer/gi/ui'
import { Button } from '@mui/material'
import { Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { hasSignInAnswer } from '../answer'
import { isMarked } from '../device'
import { followRuns } from '../inUse'
import { show, useShown } from '../shown'
import { withConnection } from './load'
import { StatusIcon } from './StatusIcon'
import { statusText } from './status'

const NEWS_MS = 6000

/** Runs the sync where it is on, and says what it did: once, inside the site's router */
export function DriveSync() {
  useEffect(() => {
    if (hasSignInAnswer() || isMarked())
      void withConnection(({ begin }) => begin())
  }, [])
  useEffect(followRuns, [])
  const { account } = useShown()
  return account ? (
    <Suspense fallback={null}>
      <Notices />
    </Suspense>
  ) : null
}

function Notices() {
  const { t } = useTranslation('settings')
  const navigate = useNavigate()
  const { news, problem } = useShown()
  const [closed, setClosed] = useState<number | 'signin'>()
  if (problem === 'signin')
    return (
      <Toast
        open={closed !== 'signin'}
        id="signin"
        onClose={() => setClosed('signin')}
        icon={<StatusIcon status="signin" />}
        message={t('driveSync.title', 'Google Drive sync')}
        detail={statusText(t, 'signin')}
        actions={
          <Button
            size="small"
            onClick={() => void withConnection(({ connect }) => connect())}
          >
            {t('driveSync.signIn', 'Sign in')}
          </Button>
        }
      />
    )
  if (!news) return null
  const { isMuchGone, isReplaced } = news
  const hasLost = isMuchGone || isReplaced
  return (
    <Toast
      key={news.id}
      open={closed !== news.id}
      id={news.id}
      duration={hasLost ? undefined : NEWS_MS}
      onClose={() => setClosed(news.id)}
      icon={<StatusIcon status={hasLost ? 'questions' : 'ok'} />}
      message={t('driveSync.news.from', {
        defaultValue: 'Updated from your other device ({{device}})',
        device: news.from,
      })}
      detail={
        isReplaced
          ? t(
              'driveSync.news.replaced',
              'Some of it was changed on both devices: the newer changes were kept. What this device had is under Earlier versions.'
            )
          : isMuchGone &&
            t('driveSync.news.less', 'Much of what was here was deleted there.')
      }
      actions={
        hasLost && (
          <Button
            size="small"
            onClick={() => {
              setClosed(news.id)
              navigate('/setting')
              show({ dialog: 'versions' })
            }}
          >
            {t('driveSync.versions.title', 'Earlier versions')}
          </Button>
        )
      }
    />
  )
}
