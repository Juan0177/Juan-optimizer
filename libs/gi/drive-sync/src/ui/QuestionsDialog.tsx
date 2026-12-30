import {
  CardHeaderCustom,
  CardThemed,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  Typography,
} from '@mui/material'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShown } from '../shown'
import type { Choice, Question } from '../sync'
import { type About, SLOTS, type Slot } from '../versions'
import {
  type Answers,
  answersTo,
  hasRoom,
  isKept,
  placesOf,
  type Side,
  withTick,
} from './answers'
import { withConnection } from './load'
import { countsText, whenText } from './text'

const SIDES = ['device', 'drive'] as const
const columnsSx = {
  display: 'grid',
  gap: 1,
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
} as const

/** Asks which databases are to stay where this device and Drive have different ones: all at once */
export function QuestionsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('settings')
  const titleId = useId()
  const { questions: open } = useShown()
  // (they stay in the window as it closes)
  const last = useRef(open)
  if (open.length) last.current = open
  const questions = last.current
  useEffect(() => {
    if (!open.length) onClose()
  }, [open, onClose])

  const [given, setGiven] = useState<Answers>(new Map())
  const [isBusy, setIsBusy] = useState(false)
  const answers = answersTo(questions, given)
  const places = placesOf(questions, answers)
  const tick = (slots: readonly Slot[], side: Side, isTicked: boolean) =>
    setGiven(
      slots.reduce<Answers>(
        (all, slot) => withTick(questions, all, slot, side, isTicked),
        answers
      )
    )
  const onContinue = async () => {
    setIsBusy(true)
    let isDone = false
    await withConnection(async ({ choose }) => {
      isDone = await choose(answers)
    })
    setIsBusy(false)
    if (!isDone) onClose()
  }

  const all = [...answers.values()]
  const isOne = questions.length === 1
  const isFull =
    !hasRoom(questions, answers) && all.some((choice) => choice !== 'both')
  return (
    <ModalWrapper
      open
      onClose={isBusy ? undefined : onClose}
      containerProps={{ maxWidth: 'sm' }}
      aria-labelledby={titleId}
    >
      <CardThemed
        sx={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: 'calc(100vh - 16px)',
          '@supports (height: 100dvh)': { maxHeight: 'calc(100dvh - 16px)' },
        }}
      >
        <CardHeaderCustom
          title={
            <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
              {isOne
                ? t(
                    'driveSync.question.title',
                    'Which database do you want to keep?'
                  )
                : t(
                    'driveSync.question.titleAll',
                    'Which databases do you want to keep?'
                  )}
            </Box>
          }
        />
        <Divider />
        <Box
          sx={{
            p: { xs: 1.5, sm: 2 },
            display: 'grid',
            gap: 2,
            overflow: 'auto',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {isOne
              ? t(
                  'driveSync.question.about',
                  'This device and your Google Drive have different ones. Tick the one you want to keep, or both.'
                )
              : t(
                  'driveSync.question.aboutAll',
                  'This device and your Google Drive have different ones. For each, tick the one you want to keep, or both.'
                )}
          </Typography>
          {isFull && (
            <Alert severity="info">
              {t('driveSync.question.full', {
                defaultValue:
                  'All {{n}} databases are in use, so only one of the two can stay.',
                n: SLOTS.length,
              })}
            </Alert>
          )}
          {!isOne && (
            <Box sx={columnsSx}>
              {SIDES.map((side) => {
                const isAll = all.every((choice) => isKept(choice, side))
                return (
                  <FormControlLabel
                    key={side}
                    disabled={isBusy}
                    control={
                      <Checkbox
                        size="small"
                        checked={isAll}
                        indeterminate={
                          !isAll && all.some((choice) => isKept(choice, side))
                        }
                        onChange={() => tick([...answers.keys()], side, !isAll)}
                      />
                    }
                    label={
                      side === 'device'
                        ? t('driveSync.question.hereAll', 'All on this device')
                        : t(
                            'driveSync.question.thereAll',
                            'All in Google Drive'
                          )
                    }
                    slotProps={{ typography: { variant: 'body2' } }}
                    sx={{ m: 0 }}
                  />
                )
              })}
            </Box>
          )}
          {questions.map((question) => (
            <Ask
              key={question.slot}
              question={question}
              choice={answers.get(question.slot)!}
              place={places.get(question.slot)}
              isBusy={isBusy}
              onTick={(side, isTicked) => tick([question.slot], side, isTicked)}
            />
          ))}
        </Box>
        <Divider />
        <Box
          sx={{
            p: { xs: 1.5, sm: 2 },
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 1,
          }}
        >
          <Button
            color="inherit"
            variant="text"
            disabled={isBusy}
            onClick={onClose}
          >
            {t('driveSync.question.later', 'Later')}
          </Button>
          <Button
            variant="contained"
            color="info"
            disabled={isBusy}
            startIcon={isBusy && <CircularProgress size={16} color="inherit" />}
            onClick={() => void onContinue()}
          >
            {t('driveSync.question.continue', 'Continue')}
          </Button>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

function Ask({
  question: { slot, here, drive },
  choice,
  place,
  isBusy,
  onTick,
}: {
  question: Question
  choice: Choice
  /** Where the one on this device goes, if both stay */
  place: Slot | undefined
  isBusy: boolean
  onTick: (side: Side, isTicked: boolean) => void
}) {
  const { t } = useTranslation('settings')
  const nameId = useId()
  const stays = t('driveSync.question.stays', {
    defaultValue: 'Database {{n}} on all your devices',
    n: slot,
  })
  const goes = t(
    'driveSync.question.goes',
    'Stays under Earlier versions for 30 days'
  )
  const moves =
    place &&
    t('driveSync.question.moves', {
      defaultValue: 'Moves to Database {{n}}',
      n: place,
    })
  return (
    <Box role="group" aria-labelledby={nameId}>
      <Typography id={nameId} component="h3" sx={{ fontWeight: 600, mb: 0.75 }}>
        {t('DatabaseCard.title')} {slot}
      </Typography>
      <Box sx={columnsSx}>
        <Database
          {...here}
          slot={slot}
          title={t('driveSync.question.here', 'On this device')}
          isTicked={isKept(choice, 'device')}
          isDisabled={isBusy}
          onTick={(isTicked) => onTick('device', isTicked)}
          fates={[stays, goes]}
          fate={moves || (choice === 'device' ? stays : goes)}
        />
        <Database
          {...drive}
          slot={slot}
          title={t('driveSync.question.there', 'In Google Drive')}
          isTicked={isKept(choice, 'drive')}
          isDisabled={isBusy}
          onTick={(isTicked) => onTick('drive', isTicked)}
          fates={[stays, goes]}
          fate={choice === 'device' ? goes : stays}
        />
      </Box>
    </Box>
  )
}

function Database({
  slot,
  title,
  name,
  counts,
  lastEdit,
  device,
  fates,
  fate,
  isTicked,
  isDisabled,
  onTick,
}: {
  slot: Slot
  title: string
  device?: string
  /** What may become of it: a tick leaves the size of the window as it is */
  fates: readonly string[]
  fate: string
  isTicked: boolean
  isDisabled: boolean
  onTick: (isTicked: boolean) => void
} & About) {
  const { t, i18n } = useTranslation('settings')
  return (
    <ButtonBase
      role="checkbox"
      aria-checked={isTicked}
      disabled={isDisabled}
      onClick={() => onTick(!isTicked)}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'left',
        p: 1.25,
        borderRadius: 1,
        bgcolor: 'contentLight.main',
        border: `1px solid ${isTicked ? theme.palette.primary.main : theme.palette.divider}`,
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Checkbox
          checked={isTicked}
          tabIndex={-1}
          aria-hidden
          size="small"
          sx={{ p: 0 }}
        />
        <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
      </Box>
      <Box sx={{ mt: 0.75, flexGrow: 1, opacity: isTicked ? 1 : 0.6 }}>
        {name !== `Database ${slot}` && (
          <Typography variant="body2" noWrap>
            {name}
          </Typography>
        )}
        <Typography variant="body2">{countsText(t, counts)}</Typography>
        <Typography variant="body2" color="text.secondary">
          {!!lastEdit &&
            t('DatabaseCard.edited', {
              defaultValue: 'Edited {{when}}',
              when: whenText(lastEdit, i18n.language),
            })}
          {device && ` (${device})`}
        </Typography>
      </Box>
      <Box
        sx={{
          mt: 0.75,
          display: 'grid',
          color: isTicked ? 'primary.light' : 'text.secondary',
        }}
      >
        {[...new Set([...fates, fate])].map((text) => (
          <Typography
            key={text}
            variant="body2"
            sx={{
              gridArea: '1 / 1',
              visibility: text === fate ? undefined : 'hidden',
            }}
          >
            {text}
          </Typography>
        ))}
      </Box>
    </ButtonBase>
  )
}
