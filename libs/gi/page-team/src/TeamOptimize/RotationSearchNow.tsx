import { RECENT_SHOWN } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type {
  CheckedNow,
  SearchStage,
  TriedNow,
} from '@genshin-optimizer/gi/rotation-search'
import { firstTold } from '@genshin-optimizer/gi/rotation-search'
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded'
import { Box, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { memo, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cutSx, FirstLabel, RotationView } from './RotationSearchRows'
import { hairline, insetSx, tokens, type } from './ui'

/** The tries a phone shows (the rest on a wider screen) */
const RECENT_PHONE = 3
/** A try's line, and the space between two (px) */
const TRY = 20
const TRY_GAP = 3
const triesHeight = (tries: number) => tries * TRY + (tries - 1) * TRY_GAP

/**
 * What a running search is at, above what it found: the rotation being checked with its first
 * rotation, as they are tried, and the last rotations played. It keeps its height: the rows below
 * stay where they are.
 */
export const SearchNow = memo(function SearchNow({
  phase,
  checking,
  recent,
  names,
  team,
  from,
}: {
  phase?: SearchStage['phase']
  checking?: CheckedNow
  recent: readonly TriedNow[]
  names: readonly RotationMember[]
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** The rotation of yours they change: what they change is marked */
  from?: readonly RotationWordStep[]
}) {
  // (it folds away as it was)
  const last = useRef(phase)
  if (phase) last.current = phase
  const at = phase ?? last.current
  return (
    <Box
      sx={{
        ...insetSx,
        px: { xs: 1.25, sm: 1.5 },
        py: 1.25,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 1,
      }}
    >
      <Checking phase={at} checking={checking} names={names} team={team} />
      {at !== 'firstBuilds' && (
        <LastTried recent={recent} names={names} from={from} />
      )}
    </Box>
  )
})

/** What is done with the rotation being checked */
const doingText = (t: TFunction, step: CheckedNow['step'], team: boolean) =>
  step === 'first'
    ? t('teamOpt.search.checkingFirst', 'Trying first rotations')
    : team
      ? t(
          'teamOpt.search.checkingTeamBuilds',
          'Finding its builds from your inventory'
        )
      : t('teamOpt.search.checkingKqmBuilds', 'Finding its KQM builds')

/** What it is at with no rotation being checked */
const quietText = (t: TFunction, phase?: SearchStage['phase']) =>
  phase === 'firstBuilds'
    ? t('teamOpt.search.checkingStart', 'Picking a rotation to start with')
    : phase === 'search'
      ? t('teamOpt.search.checkingNone', 'Looking for the next good rotation')
      : phase === 'finishing'
        ? t('teamOpt.search.checkingEnd', 'Finishing…')
        : t('teamOpt.search.checkingReady', 'Getting ready to try rotations')

const Checking = memo(function Checking({
  phase,
  checking,
  names,
  team,
}: {
  phase?: SearchStage['phase']
  checking?: CheckedNow
  names: readonly RotationMember[]
  team: boolean
}) {
  const { t } = useTranslation('page_team')
  const text = checking?.text
  const opener = checking?.opener?.text
  const steps = useMemo(
    () => (text === undefined ? undefined : rotationWords(text, names)),
    [text, names]
  )
  const first = useMemo(
    () => steps && firstTold(opener, steps, names),
    [opener, steps, names]
  )
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: '18px 22px 20px',
        rowGap: 0.375,
        alignItems: 'center',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          whiteSpace: 'nowrap',
        }}
      >
        <Typography sx={{ ...type.label, fontSize: 12 }}>
          {t('teamOpt.search.checkingNow', 'Checking now')}
        </Typography>
        {checking && (
          <Typography
            sx={{
              fontSize: 12,
              fontWeight: 600,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {doingText(t, checking.step, team)}
          </Typography>
        )}
      </Box>
      {steps ? (
        <>
          <Box sx={cutSx}>
            <RotationView steps={steps} compact oneLine />
          </Box>
          <Box sx={{ ...cutSx, display: 'flex', gap: 1 }}>
            <FirstLabel kind={first?.kind ?? 'first'} />
            {first ? (
              <RotationView steps={first.steps} compact small dim oneLine />
            ) : (
              <Box
                component="span"
                sx={{
                  fontSize: 12,
                  lineHeight: '18px',
                  color: 'text.secondary',
                  opacity: 0.8,
                  whiteSpace: 'nowrap',
                }}
              >
                {t('teamOpt.search.firstSame', 'the same as the rotation')}
              </Box>
            )}
          </Box>
        </>
      ) : (
        <Typography
          sx={{
            fontSize: 13,
            color: 'text.secondary',
            whiteSpace: 'nowrap',
            ...cutSx,
          }}
        >
          {quietText(t, phase)}
        </Typography>
      )}
    </Box>
  )
})

/** The rotations just played, newest first: which of them look better than the best with builds */
const LastTried = memo(function LastTried({
  recent,
  names,
  from,
}: {
  recent: readonly TriedNow[]
  names: readonly RotationMember[]
  from?: readonly RotationWordStep[]
}) {
  const { t } = useTranslation('page_team')
  const seen = new Map<string, number>()
  const keys = recent.map(({ text, opener }) => {
    const played = `${opener?.text ?? ''}\n${text}`
    const again = (seen.get(played) ?? 0) + 1
    seen.set(played, again)
    return `${played}\n${again}`
  })
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0.5,
        pt: 1,
        borderTop: hairline,
      }}
    >
      <Typography sx={{ ...type.label, fontSize: 12 }}>
        {t('teamOpt.search.lastTried', 'Last tried')}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gridAutoRows: `${TRY}px`,
          rowGap: `${TRY_GAP}px`,
          alignContent: 'start',
          height: {
            xs: triesHeight(RECENT_PHONE),
            sm: triesHeight(RECENT_SHOWN),
          },
        }}
      >
        {recent.map(({ text, opener, as }, i) => (
          <Try
            key={keys[i]}
            text={text}
            opener={opener?.text}
            as={as}
            names={names}
            from={from}
            wide={i >= RECENT_PHONE}
          />
        ))}
      </Box>
    </Box>
  )
})

/** (the ones still there as others come in are not read again) */
const Try = memo(function Try({
  text,
  opener,
  as,
  names,
  from,
  wide,
}: {
  text: string
  opener?: string
  as: TriedNow['as']
  names: readonly RotationMember[]
  from?: readonly RotationWordStep[]
  /** Shown only on a wider screen */
  wide: boolean
}) {
  const { t } = useTranslation('page_team')
  const steps = useMemo(() => rotationWords(text, names), [text, names])
  const setup = useMemo(
    () => firstTold(opener, steps, names)?.setup ?? [],
    [opener, steps, names]
  )
  const isBetter = as === 'better'
  return (
    <Box
      sx={{
        display: { xs: wide ? 'none' : 'flex', sm: 'flex' },
        alignItems: 'center',
        gap: 1,
        minWidth: 0,
      }}
    >
      <Box
        sx={{
          ...cutSx,
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          opacity: isBetter ? 1 : as === 'behind' ? 0.7 : 0.45,
        }}
      >
        {!!setup.length && (
          <Box
            component="span"
            title={t('teamOpt.search.firstSetup', 'Setup')}
            sx={{
              flexShrink: 0,
              px: 0.5,
              borderRadius: 0.75,
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
            }}
          >
            <RotationView steps={setup} compact small dim oneLine />
          </Box>
        )}
        <RotationView
          steps={steps}
          from={from}
          compact
          small
          dim={!isBetter}
          oneLine
        />
      </Box>
      {isBetter ? (
        <Box
          component="span"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.375,
            fontSize: 12,
            fontWeight: 600,
            color: 'success.main',
            whiteSpace: 'nowrap',
          }}
        >
          <TrendingUpRoundedIcon sx={{ fontSize: 15 }} />
          {t('teamOpt.search.triedBetter', 'looks better')}
        </Box>
      ) : (
        as === 'out' && (
          <Box
            component="span"
            sx={{
              fontSize: 12,
              color: 'text.disabled',
              whiteSpace: 'nowrap',
            }}
          >
            {t('teamOpt.search.triedNotKept', "doesn't fit")}
          </Box>
        )
      )}
    </Box>
  )
})
