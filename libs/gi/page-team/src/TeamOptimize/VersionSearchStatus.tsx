import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, CircularProgress } from '@mui/material'
import type { TFunction } from 'i18next'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { VersionSearchView } from './kqmVersionSearch'

/** Renders again every `ms` while `on` */
export function useTick(on: boolean, ms = 1000) {
  const [, setTicks] = useState(0)
  useEffect(() => {
    if (!on) return undefined
    const timer = setInterval(() => setTicks((n) => n + 1), ms)
    return () => clearInterval(timer)
  }, [on, ms])
}

/** The part of its time a search has used (none: not begun, or past it) */
export function searchShare({
  phase,
  began,
  seconds,
}: VersionSearchView & { seconds: number }) {
  if (!began || phase === 'finishing') return undefined
  return Math.min(1, (Date.now() - began) / (seconds * 1000))
}

/** A time to wait, roughly: "about 6 min" */
export function aboutTime(t: TFunction, seconds: number) {
  if (seconds < 50)
    return t('page_team:teamOpt.versions.aboutSeconds', {
      defaultValue: 'about {{count}} s',
      count: Math.max(5, Math.ceil(seconds / 5) * 5),
    })
  const minutes = Math.max(1, Math.round(seconds / 60))
  return minutes < 90
    ? t('page_team:teamOpt.versions.aboutMinutes', {
        defaultValue: 'about {{count}} min',
        count: minutes,
      })
    : t('page_team:teamOpt.versions.aboutHours', {
        defaultValue: 'about {{hours}} h',
        hours: (Math.round(minutes / 30) / 2).toLocaleString(),
      })
}

/** What a variant's search is at, in a few words */
export function useSearchPhaseText() {
  const { t } = useTranslation('page_team')
  return useCallback(
    (phase: VersionSearchView['phase']) =>
      phase === 'firstBuilds'
        ? t('teamOpt.versions.searchFirstBuilds', 'Finding first builds')
        : phase === 'finishing'
          ? t('teamOpt.versions.searchFinishing', 'Finishing its builds')
          : t('teamOpt.versions.searchRotation', 'Finding its rotation'),
    [t]
  )
}

/** How far something is, as a ring (turning while that isn't known) */
export function ProgressRing({
  value,
  size,
}: {
  value?: number
  size: number
}) {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'relative',
        display: 'inline-flex',
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <CircularProgress
        variant="determinate"
        value={100}
        size={size}
        thickness={5}
        sx={{ color: alpha(giTokens.parchment, 0.14), position: 'absolute' }}
      />
      <CircularProgress
        size={size}
        thickness={5}
        variant={value === undefined ? 'indeterminate' : 'determinate'}
        value={value === undefined ? undefined : value * 100}
        sx={{ color: giTokens.gold }}
      />
    </Box>
  )
}

export function SearchRing({
  search,
  size = 18,
}: {
  search: VersionSearchView & { seconds: number }
  size?: number
}) {
  useTick(true)
  return <ProgressRing value={searchShare(search)} size={size} />
}
