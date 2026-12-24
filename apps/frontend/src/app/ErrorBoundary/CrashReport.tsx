import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import SendRoundedIcon from '@mui/icons-material/SendRounded'
import { Box, Button, TextField, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FeedbackCrash } from '../feedbackContext'
import { sendFeedback } from '../feedbackSend'

/**
 * The crash screen's report: what the sender was doing (if they say) goes to the developer with the
 * error, the page's details and a copy of their data, as the Feedback button sends them (it is gone
 * with the page)
 */
export function CrashReport({ crash }: { crash: FeedbackCrash }) {
  const { t, i18n } = useTranslation('page_error')
  // juanlab: sent to JuanLab's Worker (feedbackSend.ts), without a copy of the sender's data
  const database = useDatabase()
  const [doing, setDoing] = useState('')
  const [contact, setContact] = useState('')
  const [status, setStatus] = useState<
    'idle' | 'sending' | 'sent' | 'error' | 'limited'
  >('idle')
  const send = async () => {
    setStatus('sending')
    setStatus(
      (
        await sendFeedback({
          kind: 'bug',
          message: doing.trim() || `The page crashed: ${crash.message}`,
          contact: contact.trim() || undefined,
          details: true,
          database,
          pathname: window.location.hash.slice(1).replace(/\?.*$/, '') || '/',
          language: i18n.language,
          gender: database.gender,
          crash,
        })
      ).status
    )
  }
  if (status === 'sent')
    return (
      <Typography color="success.main" sx={{ fontWeight: 600 }}>
        {t('crashReport.sent', 'Sent. Thank you, this helps a lot.')}
      </Typography>
    )
  return (
    <Box sx={{ display: 'grid', gap: 1.25 }}>
      <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
        {t('crashReport.title', 'Send this to the developer')}
      </Typography>
      <TextField
        multiline
        minRows={2}
        size="small"
        value={doing}
        onChange={(e) => setDoing(e.target.value)}
        placeholder={t(
          'crashReport.doing',
          'What were you doing when it happened? (optional)'
        )}
      />
      <Box
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
      >
        <TextField
          size="small"
          value={contact}
          onChange={(e) => setContact(e.target.value.slice(0, 100))}
          placeholder={t(
            'crashReport.contact',
            'Discord name, for a reply (optional)'
          )}
          sx={{ flex: '1 1 220px' }}
        />
        <Button
          variant="contained"
          startIcon={<SendRoundedIcon />}
          disabled={status === 'sending'}
          onClick={send}
        >
          {status === 'sending'
            ? t('crashReport.sending', 'Sending…')
            : t('crashReport.send', 'Send report')}
        </Button>
      </Box>
      <Typography variant="caption" color="text.secondary">
        {status === 'error'
          ? t(
              'crashReport.error',
              'Could not send it. Check the connection and try again.'
            )
          : status === 'limited'
            ? t('crashReport.limited', 'Too many reports for now: try later.')
            : t(
                'crashReport.whatPublic',
                'It sends the error, this page’s details and your last few clicks. What you write becomes a public issue on GitHub; the details are seen only by whoever runs the site.'
              )}
      </Typography>
    </Box>
  )
}
