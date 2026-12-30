import {
  CardHeaderCustom,
  CardThemed,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Divider,
  Radio,
  Typography,
} from '@mui/material'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShown } from '../shown'
import type { Choice, Question } from '../sync'
import type { About } from '../versions'
import { withConnection } from './load'
import { countsText, whenText } from './text'

/** Asks, one database after the other, which one it is to be where this device and Drive differ */
export function QuestionsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('settings')
  const titleId = useId()
  const { questions } = useShown()
  const [question] = questions
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'sm' }}
      aria-labelledby={titleId}
    >
      <CardThemed>
        <CardHeaderCustom
          title={
            <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
              {t(
                'driveSync.question.title',
                'Which database do you want to keep?'
              )}
            </Box>
          }
        />
        <Divider />
        {question && (
          <Ask key={question.slot} question={question} onClose={onClose} />
        )}
      </CardThemed>
    </ModalWrapper>
  )
}

function Ask({
  question: { slot, here, drive, free },
  onClose,
}: {
  question: Question
  onClose: () => void
}) {
  const { t } = useTranslation('settings')
  const [choice, setChoice] = useState<Choice>(free ? 'both' : 'drive')
  const [isBusy, setIsBusy] = useState(false)
  const onContinue = async () => {
    setIsBusy(true)
    await withConnection(({ choose }) => choose(slot, choice))
    setIsBusy(false)
  }
  // (none is left to ask: the dialog closes with the last answer)
  const { questions } = useShown()
  const isLast = questions.length === 1
  const options: { value: Choice; title: string; detail: string }[] = [
    ...(free
      ? [
          {
            value: 'both' as const,
            title: t('driveSync.question.both', 'Keep both'),
            detail: t('driveSync.question.bothDetail', {
              defaultValue:
                'The one from Google Drive is used here. The one on this device moves to Database {{n}}, and you can switch between them in the settings.',
              n: free,
            }),
          },
        ]
      : []),
    {
      value: 'drive',
      title: t('driveSync.question.drive', 'Use the one from Google Drive'),
      detail: t(
        'driveSync.question.driveDetail',
        'The one on this device stays under Earlier versions for 30 days.'
      ),
    },
    {
      value: 'device',
      title: t('driveSync.question.device', 'Use the one on this device'),
      detail: t(
        'driveSync.question.deviceDetail',
        'It takes the other’s place on all your devices. That one stays under Earlier versions for 30 days.'
      ),
    },
  ]
  return (
    <Box sx={{ p: { xs: 1.5, sm: 2 }, display: 'grid', gap: 2 }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
        }}
      >
        <Side
          title={t('driveSync.question.here', 'On this device')}
          {...here}
        />
        <Side
          title={t('driveSync.question.there', 'In Google Drive')}
          {...drive}
        />
      </Box>
      <Box role="radiogroup" sx={{ display: 'grid', gap: 1 }}>
        {options.map(({ value, title, detail }) => (
          <Option
            key={value}
            isPicked={choice === value}
            onPick={() => setChoice(value)}
            title={title}
            detail={detail}
          />
        ))}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
        <Button color="inherit" variant="text" onClick={onClose}>
          {t('driveSync.question.later', 'Later')}
        </Button>
        <Button
          variant="contained"
          color="info"
          disabled={isBusy}
          startIcon={isBusy && <CircularProgress size={16} color="inherit" />}
          onClick={() => void onContinue().then(isLast ? onClose : undefined)}
        >
          {t('driveSync.question.continue', 'Continue')}
        </Button>
      </Box>
    </Box>
  )
}

function Side({
  title,
  name,
  counts,
  lastEdit,
  device,
}: { title: ReactNode; device?: string } & About) {
  const { t, i18n } = useTranslation('settings')
  return (
    <CardThemed bgt="light" sx={{ p: 1.5 }}>
      <Typography variant="body2" color="text.secondary">
        {title}
      </Typography>
      <Typography noWrap sx={{ fontWeight: 600 }}>
        {name}
      </Typography>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        {countsText(t, counts)}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {!!lastEdit &&
          t('DatabaseCard.edited', {
            defaultValue: 'Edited {{when}}',
            when: whenText(lastEdit, i18n.language),
          })}
        {device && ` (${device})`}
      </Typography>
    </CardThemed>
  )
}

function Option({
  isPicked,
  onPick,
  title,
  detail,
}: {
  isPicked: boolean
  onPick: () => void
  title: string
  detail: string
}) {
  return (
    <ButtonBase
      role="radio"
      aria-checked={isPicked}
      onClick={onPick}
      sx={(theme) => ({
        justifyContent: 'flex-start',
        alignItems: 'flex-start',
        textAlign: 'left',
        p: 1.25,
        borderRadius: 1,
        border: `1px solid ${isPicked ? theme.palette.primary.main : theme.palette.divider}`,
      })}
    >
      <Radio
        checked={isPicked}
        tabIndex={-1}
        aria-hidden
        size="small"
        sx={{ p: 0.25, mr: 1 }}
      />
      <Box>
        <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary">
          {detail}
        </Typography>
      </Box>
    </ButtonBase>
  )
}
