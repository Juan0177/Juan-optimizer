import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box, Typography, useMediaQuery, useTheme } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull } from './format'
import {
  AnimatedNumber,
  DrawnCheck,
  Elapsed,
  ease,
  reducedMotion,
} from './motion'
import { RunMembers, type RunMemberView } from './RunMembers'
import { numSx, type } from './ui'

/** Whether the bar has a phone's room: its labels are shorter there, the figures stay whole */
export const useNarrowBar = () =>
  useMediaQuery(useTheme().breakpoints.down('sm'))

/** A run's members; on a phone the one whose turn it is, or a check once the run is over */
export function RunAvatars({
  members,
  turn,
  finished,
}: {
  members: RunMemberView[]
  turn?: CharacterKey
  finished?: boolean
}) {
  return (
    <>
      <Box sx={{ display: { xs: 'none', sm: 'flex' } }}>
        <RunMembers members={members} />
      </Box>
      {(turn || finished) && (
        <Box
          sx={{
            display: { xs: 'flex', sm: 'none' },
            flexShrink: 0,
            '@media (max-width: 345px)': { display: 'none' },
          }}
        >
          {turn ? (
            <RunMembers
              members={[{ characterKey: turn, state: 'current' }]}
              size={24}
            />
          ) : (
            <DrawnCheck size={24} />
          )}
        </Box>
      )}
    </>
  )
}

/** What a run is doing and for whom (or what it found), over its damage per second */
export function RunText({
  title,
  turn,
  detail,
  dps,
  note,
}: {
  title: string
  turn?: CharacterKey
  /** More on a turn that takes long */
  detail?: string
  dps?: { rate: number; gain?: number; label: string }
  /** In place of `dps` until there is one */
  note?: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const narrow = useNarrowBar()
  return (
    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
      <Typography noWrap sx={{ ...type.body, ...numSx, lineHeight: 1.45 }}>
        <Box component="span" role="status" sx={{ fontWeight: 600 }}>
          <Box
            component="span"
            key={title}
            sx={{
              display: 'inline-block',
              '@keyframes runTitleIn': {
                from: { opacity: 0, transform: 'translateY(5px)' },
                to: { opacity: 1, transform: 'none' },
              },
              animation: `runTitleIn .3s ${ease.silk}`,
              [reducedMotion]: { animation: 'none' },
            }}
          >
            {title}
          </Box>
        </Box>
        {(turn || detail) && (
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            {turn && (
              <>
                {' · '}
                <CharacterName characterKey={turn} gender={gender} />
              </>
            )}
            {detail && ` · ${detail}`}
          </Box>
        )}
      </Typography>
      {dps ? (
        <Typography
          component="div"
          sx={{
            ...type.label,
            ...numSx,
            lineHeight: 1.45,
            display: 'flex',
            whiteSpace: 'nowrap',
          }}
        >
          <Box
            component="span"
            sx={{ mr: 0.5, color: 'text.primary', fontWeight: 650 }}
          >
            <AnimatedNumber
              value={dps.rate}
              duration={500}
              format={(v) => formatRateFull(v, undefined)}
            />
          </Box>
          <Box
            component="span"
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {narrow ? t('teamOpt.header.dps', 'DPS') : dps.label}
          </Box>
          {!!dps.gain && dps.gain > 0.0005 && (
            <Box
              component="span"
              sx={{ ml: 0.75, color: 'success.light', fontWeight: 650 }}
            >
              {formatGain(dps.gain)}
            </Box>
          )}
        </Typography>
      ) : (
        note && (
          <Typography noWrap sx={{ ...type.label, ...numSx, lineHeight: 1.45 }}>
            {note}
          </Typography>
        )
      )}
    </Box>
  )
}

/** How far a run is (`percent`, when it can tell), over how long it has been going */
export function RunClock({
  percent,
  startTime,
  more,
}: {
  percent?: number
  startTime: number
  /** Before the time, where there is room */
  more?: ReactNode
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        flexShrink: 0,
        pl: { xs: 0, sm: 1 },
        textAlign: 'end',
        whiteSpace: 'nowrap',
      }}
    >
      {percent !== undefined && (
        <Typography
          sx={{ ...type.body, ...numSx, fontWeight: 600, lineHeight: 1.45 }}
        >
          <AnimatedNumber
            value={percent}
            duration={250}
            reserve="end"
            format={(v) => `${Math.round(v)}%`}
          />
        </Typography>
      )}
      <Typography sx={{ ...type.label, ...numSx, lineHeight: 1.45 }}>
        {more && (
          <Box component="span" sx={{ display: { xs: 'none', md: 'inline' } }}>
            {more}
            {' · '}
          </Box>
        )}
        <Elapsed
          startTime={startTime}
          format={(seconds) =>
            t('teamOpt.run.elapsed', {
              defaultValue: '{{seconds}} s',
              seconds,
            })
          }
        />
      </Typography>
    </Box>
  )
}
