// juanlab: find the best teams, the foot of the dialog's modes: what the search is doing, Stop and Search
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { Box, Button, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode, RefObject } from 'react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { FinishLight, ProgressBeam } from '../motion'
import { numSx, type } from '../ui'
import { Progress, shareDone } from './DialogParts'
import type { BestTeamsProgress } from './search'

/**
 * Stop goes when the search ends: the focus it had goes to the results, or to Search to try again
 */
export function useSearchFocus(running: boolean) {
  const results = useRef<HTMLDivElement>(null)
  const stopButton = useRef<HTMLButtonElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!running) return undefined
    stopButton.current?.focus()
    return () => {
      // (on Stop's going the page or the dialog around it takes the focus)
      const { activeElement } = document
      const lost =
        !activeElement ||
        (activeElement !== searchButton.current &&
          activeElement.contains(searchButton.current))
      if (lost)
        (results.current ?? searchButton.current)?.focus({
          preventScroll: true,
        })
    }
  }, [running])
  return { results, stopButton, searchButton }
}

export function SearchFooter({
  running,
  estimates,
  trying,
  idle,
  note,
  warning,
  finished,
  canSearch,
  low = false,
  describedBy,
  stopButton,
  searchButton,
  onStop,
  onSearch,
  onClose,
}: {
  /** The search that goes on, if any */
  running?: { progress?: BestTeamsProgress; stopping?: boolean }
  /** The estimates' part of the time, if not half */
  estimates?: number
  /** The team it is trying, for a screen reader */
  trying?: string
  /** Nothing searched yet: the dialog can be left from here too */
  idle: boolean
  /** While nothing runs */
  note: ReactNode
  warning: boolean
  /** `useRunFinish` */
  finished: number | undefined
  canSearch: boolean
  /** The buttons are in line with the note's last line (it has a button of its own) */
  low?: boolean
  /** The id of what says why it cannot */
  describedBy?: string
  stopButton: RefObject<HTMLButtonElement>
  searchButton: RefObject<HTMLButtonElement>
  onStop: () => void
  onSearch: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('juanlab')
  return (
    <>
      {/* (the stages for a screen reader, not each count; the results say the end) */}
      <Box role="status" sx={visuallyHidden}>
        {running &&
          t(
            !running.progress
              ? 'bestTeams.searchStarted'
              : running.progress.stage === 'full'
                ? 'bestTeams.stageFull'
                : 'bestTeams.stageEstimate'
          )}
      </Box>
      <Box
        sx={
          low
            ? {
                display: 'flex',
                flex: 1,
                minWidth: 0,
                alignItems: 'flex-end',
                gap: 1,
              }
            : { display: 'contents' }
        }
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {running ? (
            <Progress
              progress={running.progress}
              estimates={estimates}
              trying={trying}
            />
          ) : (
            <Typography
              component="div"
              sx={{
                ...type.label,
                ...numSx,
                ...(warning && { color: 'warning.main' }),
              }}
            >
              {note}
            </Typography>
          )}
        </Box>
        {running && (
          <Button
            key="stop"
            ref={stopButton}
            variant="contained"
            color="secondary"
            disabled={running.stopping}
            onClick={onStop}
          >
            {t('bestTeams.stop')}
          </Button>
        )}
        {idle && (
          <Button key="cancel" color="inherit" onClick={onClose}>
            {t('bestTeams.cancel')}
          </Button>
        )}
        <Button
          ref={searchButton}
          variant="contained"
          disabled={!canSearch}
          aria-describedby={describedBy}
          onClick={onSearch}
          sx={{
            minWidth: 88,
            ...(canSearch && giCtaSx),
          }}
        >
          {t('bestTeams.search')}
        </Button>
      </Box>
      {running && (
        <ProgressBeam value={shareDone(running.progress, estimates)} />
      )}
      {finished !== undefined && <FinishLight />}
    </>
  )
}
