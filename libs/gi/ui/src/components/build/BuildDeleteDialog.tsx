import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material'
import { useCallback, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type BuildRef, buildUses, removeBuildWithUndo } from '../../util'
import { CharacterName } from '../character'
import { showUndoToast } from '../UndoToast'

/**
 * Delete for a build: a confirmation naming the teams on it (they fall back to Equipped), then an
 * Undo toast. `request` opens it; render `dialog` once.
 */
export function useBuildDelete() {
  const [target, setTarget] = useState<BuildRef & { name: string }>()
  const request = useCallback(
    (ref: BuildRef, name: string) => setTarget({ ...ref, name }),
    []
  )
  const dialog = (
    <BuildDeleteDialog target={target} onClose={() => setTarget(undefined)} />
  )
  return { request, dialog }
}

function BuildDeleteDialog({
  target,
  onClose,
}: {
  target: (BuildRef & { name: string }) | undefined
  onClose: () => void
}) {
  const { t } = useTranslation('build')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const titleId = useId()
  const uses = useMemo(
    () => (target ? buildUses(database, target) : []),
    [database, target]
  )
  const teams = new Set(uses.map((use) => use.teamId)).size
  const remove = () => {
    if (!target) return
    const undo = removeBuildWithUndo(database, target)
    onClose()
    if (!undo) return
    showUndoToast({
      message: t('delete.done', {
        defaultValue: 'Deleted “{{name}}”',
        name: target.name,
      }),
      detail: teams
        ? t('delete.doneTeams', {
            defaultValue_one: '{{count}} team went back to Equipped',
            defaultValue_other: '{{count}} teams went back to Equipped',
            count: teams,
          })
        : undefined,
      undo,
    })
  }
  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      aria-labelledby={titleId}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle id={titleId} sx={{ pb: 1 }}>
        {t('delete.title', {
          defaultValue: 'Delete “{{name}}”?',
          name: target?.name ?? '',
        })}
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1 }}>
        {uses.length ? (
          <>
            <Typography sx={{ fontSize: 14 }}>
              {t('delete.used', {
                defaultValue_one:
                  'Used by {{count}} team. It goes back to the equipped build.',
                defaultValue_other:
                  'Used by {{count}} teams. Each goes back to the equipped build.',
                count: teams,
              })}
            </Typography>
            <Box
              component="ul"
              sx={{
                m: 0,
                pl: 2.25,
                display: 'grid',
                gap: 0.25,
                fontSize: 13.5,
                maxHeight: 220,
                overflowY: 'auto',
              }}
            >
              {uses.map((use) => (
                <li key={`${use.teamId}-${use.characterKey}-${use.as}`}>
                  <Box component="span" sx={{ fontWeight: 600 }}>
                    {use.teamName}
                  </Box>
                  {' · '}
                  <CharacterName
                    characterKey={use.characterKey}
                    gender={gender}
                  />
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    {' · '}
                    {use.as === 'active'
                      ? t('delete.asActive', 'in use')
                      : use.as === 'compare'
                        ? t('delete.asCompare', 'compared against')
                        : t('delete.asPrevious', 'back link from theorycraft')}
                  </Box>
                </li>
              ))}
            </Box>
          </>
        ) : (
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
            {t('delete.unused', 'No team uses it.')}
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={onClose}>
          {t('delete.cancel', 'Cancel')}
        </Button>
        <Button variant="contained" color="error" onClick={remove}>
          {t('delete.confirm', 'Delete')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
