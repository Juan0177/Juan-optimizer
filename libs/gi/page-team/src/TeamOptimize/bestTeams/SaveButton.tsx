// juanlab: find the best teams, a row's Save and, once saved, the way to its team
import { Button, Tooltip, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DrawnCheck } from '../motion'
import { type } from '../ui'
import { DataChanged } from './keptResult'
import type { BestTeamRow } from './searchRows'

/** Gives the id of the team it made */
export type SaveRow = (
  row: BestTeamRow
) => string | void | Promise<string | void>

/**
 * Saves the row as a team: once, unless it fails, then it opens that team; never with builds that
 * are not its own any more. One button throughout, never `disabled` while it can have the focus
 */
export function SaveButton({
  row,
  changed,
  onSave,
  savedAs,
  onOpenTeam,
}: {
  row: BestTeamRow
  changed: boolean
  onSave: SaveRow
  savedAs?: (row: BestTeamRow) => string | undefined
  onOpenTeam?: (teamId: string) => void
}) {
  const { t } = useTranslation('juanlab')
  const whyId = useId()
  const [state, setState] = useState<'saving' | 'saved' | 'failed'>()
  const [made, setMade] = useState<string>()
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])
  const teamId = made ?? savedAs?.(row)
  const saved = state === 'saved' || !!teamId
  const stale = changed && !saved
  const off = stale || state === 'saving'
  const save = async () => {
    setState('saving')
    try {
      const id = await onSave(row)
      if (gone.current) return
      if (id) setMade(id)
      setState('saved')
    } catch (e) {
      if (!(e instanceof DataChanged)) console.error(e)
      if (!gone.current) setState('failed')
    }
  }
  return (
    <>
      {state === 'failed' && !stale && (
        <Typography
          role="alert"
          sx={{ ...type.label, color: 'error.main', alignSelf: 'center' }}
        >
          {t('bestTeams.saveFailed')}
        </Typography>
      )}
      {stale && (
        <span id={whyId} style={visuallyHidden}>
          {t('bestTeams.saveStale')}
        </span>
      )}
      <span role="status" style={visuallyHidden}>
        {state === 'saved' && t('bestTeams.savedTeam')}
      </span>
      <Tooltip
        arrow
        describeChild
        title={stale ? t('bestTeams.saveStale') : ''}
      >
        <Button
          size="small"
          variant="contained"
          color="secondary"
          disabled={saved && !(teamId && onOpenTeam)}
          aria-disabled={off || undefined}
          aria-describedby={stale ? whyId : undefined}
          startIcon={saved ? <DrawnCheck /> : undefined}
          onClick={() => {
            if (off) return
            if (!saved) void save()
            else if (teamId) onOpenTeam?.(teamId)
          }}
          sx={off ? { opacity: 0.5, cursor: 'default' } : undefined}
        >
          {t(
            !saved
              ? 'bestTeams.save'
              : teamId && onOpenTeam
                ? 'bestTeams.openSaved'
                : 'bestTeams.saved'
          )}
        </Button>
      </Tooltip>
    </>
  )
}
