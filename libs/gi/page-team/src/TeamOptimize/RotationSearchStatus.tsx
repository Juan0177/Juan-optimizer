import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type {
  RotationSearchBase,
  SearchOutcome,
  SearchStage,
} from '@genshin-optimizer/gi/rotation-search'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import { alpha, Box, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotationView, reducedMotion } from './RotationSearchRows'
import { insetSx, numSx, tokens, type } from './ui'

/** A search: when its time began, its limit (s; none while it finds first builds) and its end */
export interface SearchRun {
  start: number
  budget?: number
  end?: number
}

/** What a search is doing, or what it did, in its status line */
export function searchStatusText(
  t: TFunction,
  {
    stage,
    played,
    built,
    ended,
    written,
  }: {
    /** While it runs */
    stage?: SearchStage
    played: number
    /** The rotations it found builds for */
    built: number
    ended?: SearchOutcome['ended']
    /** It starts from a rotation of yours */
    written: boolean
  }
): string {
  const counts = () =>
    [
      t('teamOpt.search.triedCount', {
        defaultValue_one: '{{played}} rotation tried',
        defaultValue_other: '{{played}} rotations tried',
        count: played,
        played: played.toLocaleString(),
      }),
      built &&
        t('teamOpt.search.builtCount', {
          defaultValue_one: '{{count}} with builds of its own',
          defaultValue_other: '{{count}} with builds of their own',
          count: built,
        }),
    ]
      .filter(Boolean)
      .join(' · ')
  if (stage?.phase === 'firstBuilds')
    return written
      ? t('teamOpt.search.buildsForYours', 'Finding builds for your rotation')
      : t('teamOpt.search.buildsToStart', 'Finding builds to start with')
  if (stage?.phase === 'finishing')
    return t('teamOpt.search.finishingBest', 'Finishing the best one’s builds…')
  if (stage?.phase === 'search') return counts()
  if (!ended)
    return played ? counts() : t('teamOpt.search.starting', 'Starting…')
  const why =
    ended === 'converged'
      ? t('teamOpt.search.nothingBetter', 'nothing more to gain')
      : ended === 'time'
        ? t('teamOpt.search.timeUp', 'time up')
        : t('teamOpt.search.stopped', 'stopped')
  return `${counts()} · ${why}`
}

/** The builds a search plays with, as a key: another run, or other builds picked, changes it */
export const searchBuildsKey = (base: RotationSearchBase) =>
  JSON.stringify([
    base.rotationKey,
    base.result.after.total,
    base.result.builds,
    'weapons' in base.result ? base.result.weapons : undefined,
  ])

/** Why the search shown is from before: what changed in the tab since (`settings`: any of them) */
export type StaleReason = 'used' | 'rotation' | 'builds' | 'settings'

/** The main DPS a search had, where another one is picked now (their names) */
export interface OtherMain {
  before: string
  now: string
}

/** A search kept from before the tab changed: what changed, and that searching again refreshes it */
export function StaleNote({
  reason,
  otherMain,
  searchedFrom,
}: {
  reason?: StaleReason
  otherMain?: OtherMain
  /** The rotation it searched from, when yours changed */
  searchedFrom?: readonly RotationWordStep[]
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        ...insetSx,
        px: 1.5,
        py: 1.25,
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 1,
        rowGap: 0.75,
        alignItems: 'start',
      }}
    >
      <HistoryRoundedIcon
        sx={{ fontSize: 18, color: 'text.secondary', mt: 0.125 }}
      />
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
        {otherMain
          ? t('teamOpt.search.staleMain', {
              defaultValue:
                'From your last search, with {{before}} as the main DPS. Search again for rotations with {{now}} on the field.',
              ...otherMain,
            })
          : reason === 'used'
            ? t(
                'teamOpt.search.staleUsed',
                'From your last search: you’ve since used one of its rotations. Search again to search from it.'
              )
            : reason === 'rotation'
              ? t(
                  'teamOpt.search.staleRotation',
                  'From your last search, before your rotation changed. Search again to search from the one you have now.'
                )
              : reason === 'builds'
                ? t(
                    'teamOpt.search.staleBuilds',
                    'From your last search, before the builds changed: its gains are against the earlier builds. Search again to refresh it.'
                  )
                : t(
                    'teamOpt.search.staleTab',
                    'From your last search, before this tab’s settings changed: its builds and DPS are for the earlier ones. Search again to refresh it.'
                  )}
      </Typography>
      {searchedFrom && !otherMain && (
        <Box sx={{ gridColumn: 2, display: 'grid', gap: 0.5, minWidth: 0 }}>
          <Typography sx={type.label}>
            {t('teamOpt.search.searchedFrom', 'It searched from')}
          </Typography>
          <RotationView steps={searchedFrom} compact />
        </Box>
      )}
    </Box>
  )
}

/** Over the rotations found: whose builds they have, and what their gains are against */
export function FoundHead({
  title,
  note,
  isBelow = false,
}: {
  title: string
  note: string
  /** Over those that don't beat yours */
  isBelow?: boolean
}) {
  return (
    <Box
      sx={{
        ...numSx,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 34,
        px: 0.25,
        fontSize: 13,
        fontWeight: 500,
        color: 'text.secondary',
      }}
    >
      {!isBelow && (
        <CheckCircleRoundedIcon sx={{ fontSize: 15, color: 'success.main' }} />
      )}
      <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
        {title}
      </Box>
      <Box component="span" sx={{ fontSize: 12, textAlign: 'right' }}>
        {note}
      </Box>
    </Box>
  )
}

/**
 * The time limit's bar: the browser fills it over the time left (nothing re-renders per tick),
 * and it runs to the end when the search ends
 */
export function TimeBar({
  run,
  running,
  stopped,
}: {
  run: SearchRun
  running: boolean
  /** Stopped by hand: the bar stays where it was */
  stopped: boolean
}) {
  const bar = useRef<HTMLDivElement>(null)
  const last = useRef<string>()
  useLayoutEffect(() => {
    const el = bar.current
    if (!el || typeof el.animate !== 'function') return undefined
    if (run.budget === undefined) {
      // (how long the first builds take isn't known: a part of the line goes along it)
      el.style.transform = running ? 'scaleX(0)' : ''
      if (!running || reducedMotion()) return undefined
      const goes = el.animate(
        [
          { transform: 'translateX(-30%) scaleX(0.3)' },
          { transform: 'translateX(100%) scaleX(0.3)' },
        ],
        {
          duration: 1400,
          easing: 'ease-in-out',
          iterations: Number.POSITIVE_INFINITY,
        }
      )
      return () => goes.cancel()
    }
    if (!running && stopped) {
      const at = Math.min(
        1,
        Math.max(0, ((run.end ?? Date.now()) - run.start) / (run.budget * 1000))
      )
      el.style.transform = last.current ?? `scaleX(${at})`
      last.current = undefined
      return undefined
    }
    el.style.transform = ''
    if (!running) {
      if (last.current && !reducedMotion())
        el.animate([{ transform: last.current }, { transform: 'scaleX(1)' }], {
          duration: 280,
          easing: tokens.ease,
        })
      last.current = undefined
      return undefined
    }
    const total = run.budget * 1000
    const from = Math.min(1, Math.max(0, (Date.now() - run.start) / total))
    const fill = el.animate(
      [{ transform: `scaleX(${from})` }, { transform: 'scaleX(1)' }],
      {
        duration: Math.max(0, total * (1 - from)),
        easing: 'linear',
        fill: 'forwards',
      }
    )
    return () => {
      last.current = getComputedStyle(el).transform
      fill.cancel()
    }
  }, [running, run, stopped])
  return (
    <Box
      sx={{
        height: 4,
        borderRadius: 999,
        overflow: 'hidden',
        bgcolor: alpha(giTokens.parchment, 0.08),
      }}
    >
      <Box
        ref={bar}
        sx={{
          height: '100%',
          borderRadius: 999,
          bgcolor: tokens.gold,
          transformOrigin: 'left',
          transform: 'scaleX(1)',
          willChange: 'transform',
        }}
      />
    </Box>
  )
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The time taken (and the limit, while it runs): only this re-renders each second */
export function Clock({ run, running }: { run: SearchRun; running: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  const taken = ((running ? now : (run.end ?? now)) - run.start) / 1000
  return (
    <Box component="span" sx={{ ...numSx, whiteSpace: 'nowrap' }}>
      {clock(taken)}
      {running && run.budget !== undefined && ` / ${clock(run.budget)}`}
    </Box>
  )
}
