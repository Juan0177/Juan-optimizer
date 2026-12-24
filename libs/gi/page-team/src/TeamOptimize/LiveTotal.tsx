import { Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { formatGain, formatRateFull } from './format'
import { type Live, useLive } from './livePick'
import { AnimatedNumber } from './motion'
import { numSx } from './ui'

/** The team's figure: a row's just picked (`live`) until its team is worked out, then `value` */
export function LiveTotal({
  live,
  value,
  rotationTime,
  liveTime = rotationTime,
  from,
  duration = 420,
  reserve,
}: {
  live: Live<number | undefined>
  value: number
  rotationTime?: number
  /** The rotation time the picked row's damage is over (default: the same) */
  liveTime?: number
  /** The first figure shown (a fresh result: 0) */
  from?: number
  duration?: number
  /** Keeps the room of the wider figure while it rolls */
  reserve?: 'start' | 'end'
}) {
  const ahead = useLive(live)
  // juanlab: the figure as the site's language writes it (63.592 in Italian)
  const { i18n } = useTranslation()
  const language = i18n?.language
  return (
    <AnimatedNumber
      value={
        ahead !== undefined
          ? ahead / (liveTime || 1)
          : value / (rotationTime || 1)
      }
      format={(figure) => formatRateFull(figure, undefined, language)}
      from={from}
      duration={duration}
      reserve={reserve}
    />
  )
}

/** What the pick changes the team's damage by, against the run's own (`from`) */
export function LiveGain({
  live,
  value,
  from,
}: {
  live: Live<number | undefined>
  value: number
  from: number
}) {
  const total = useLive(live) ?? value
  const { i18n } = useTranslation()
  return (
    <Typography
      component="span"
      sx={{
        fontSize: 12.5,
        fontWeight: 600,
        ...numSx,
        color: total >= from ? 'success.main' : 'text.secondary',
      }}
    >
      {formatGain(total / from - 1, i18n?.language)}
    </Typography>
  )
}
