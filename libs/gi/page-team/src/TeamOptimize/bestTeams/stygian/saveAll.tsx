// juanlab: three teams for Stygian Onslaught, saving the three together
import { Box, Button, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DrawnCheck } from '../../motion'
import { quickSx, type } from '../../ui'
import { DataChanged } from '../keptResult'
import type { BestTeamRow } from '../searchRows'
import type { TrioRow } from './types'

/** Of the rows it was made with, and no others: a new search's teams are not saved yet */
interface Save {
  teams: (BestTeamRow | undefined)[]
  state: 'saving' | 'saved' | 'failed'
  ids?: readonly string[]
}

/**
 * Saving the teams of these rows, once. `saved`: the ids they were saved as before, one per row with
 * a team; of another number they are not these rows'
 */
export function useSave(
  rows: readonly TrioRow[],
  onSave: (() => Promise<string[]>) | undefined,
  saved: readonly string[] | undefined
) {
  const [last, setLast] = useState<Save>()
  const current =
    last?.teams.length === rows.length &&
    last.teams.every((team, i) => team === rows[i]!.row)
      ? last
      : undefined
  const save = async () => {
    if (!onSave) return
    const teams = rows.map((r) => r.row)
    const end = (state: Save['state'], ids?: readonly string[]) =>
      setLast((s) => (s?.teams === teams ? { teams, state, ids } : s))
    setLast({ teams, state: 'saving' })
    try {
      end('saved', await onSave())
    } catch (e) {
      if (!(e instanceof DataChanged)) console.error(e)
      end('failed')
    }
  }
  const before =
    saved?.length && saved.length === rows.filter((r) => r.row).length
      ? saved
      : undefined
  return {
    save,
    state: before ? 'saved' : current?.state,
    ids: before ?? current?.ids,
  }
}

/** All the teams shown, once, when each is settled; else it says why not, in words */
export function SaveAll({
  teams,
  running,
  changed,
  saving: { save, state },
}: {
  teams: readonly TrioRow[]
  running: boolean
  changed: boolean
  saving: ReturnType<typeof useSave>
}) {
  const { t } = useTranslation('juanlab')
  const whyId = useId()
  const saved = state === 'saved'
  const why = saved
    ? undefined
    : running
      ? t('bestTeams.stygian.saveRunning')
      : changed
        ? t('bestTeams.saveStale')
        : teams.some((r) => !r.settled)
          ? t('bestTeams.stygian.saveEstimate')
          : undefined
  // (never `disabled`: it may have the focus)
  const off = !!why || saved || state === 'saving'
  return (
    <Box
      sx={{
        ml: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        columnGap: 1.25,
        rowGap: 0.5,
      }}
    >
      {why && (
        <Typography id={whyId} component="span" sx={type.label}>
          {why}
        </Typography>
      )}
      {state === 'failed' && !why && (
        <Typography
          role="alert"
          component="span"
          sx={{ ...type.label, color: 'error.main' }}
        >
          {t('bestTeams.stygian.saveFailed')}
        </Typography>
      )}
      <span role="status" style={visuallyHidden}>
        {saved && t('bestTeams.stygian.savedTeams')}
      </span>
      <Button
        variant="contained"
        color="secondary"
        aria-disabled={off || undefined}
        aria-describedby={why ? whyId : undefined}
        startIcon={saved ? <DrawnCheck /> : undefined}
        onClick={() => {
          if (!off) void save()
        }}
        sx={{ ...quickSx, ...(off && { opacity: 0.5, cursor: 'default' }) }}
      >
        {saved
          ? t('bestTeams.saved')
          : teams.length === 1
            ? t('bestTeams.stygian.saveOne')
            : t('bestTeams.stygian.save', { n: teams.length })}
      </Button>
    </Box>
  )
}
