import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { removeTeamWithUndo, teamsWithLoadout } from '../../util'
import { showUndoToast } from '../UndoToast'

/** Asks before a team is deleted, and what goes with it; a toast then brings all of it back */
export function TeamDelModal({
  teamId,
  show,
  onHide,
  onDel,
}: {
  teamId: string
  show: boolean
  onHide: () => void
  onDel: () => void
}) {
  const { t } = useTranslation(['page_team', 'ui', 'charNames_gen'])
  const titleId = useId()
  const database = useDatabase()
  const { gender } = useDBMeta()
  const team = useTeam(teamId)
  const [withVersions, setWithVersions] = useState(true)
  const [withLoadouts, setWithLoadouts] = useState(true)
  if (!team) return null
  const versionIds = show
    ? database.teams.keys.filter(
        (id) => id !== teamId && database.teams.get(id)?.versionOf === teamId
      )
    : []
  const going = new Set([teamId, ...(withVersions ? versionIds : [])])
  // (its loadouts that no team left would use)
  const loadouts = show
    ? team.loadoutData.flatMap((datum) => {
        const loadout = datum && database.teamChars.get(datum.teamCharId)
        return loadout &&
          teamsWithLoadout(database, datum.teamCharId).every(([id]) =>
            going.has(id)
          )
          ? [{ id: datum.teamCharId, characterKey: loadout.key }]
          : []
      })
    : []
  const characterName = (characterKey: CharacterKey) =>
    t(`charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`)
  const onDelete = () => {
    const undo = removeTeamWithUndo(database, teamId, {
      versionIds: withVersions ? versionIds : [],
      loadoutIds: withLoadouts ? loadouts.map(({ id }) => id) : [],
    })
    onHide()
    onDel()
    showUndoToast({
      message: t('teamDelModal.done', {
        defaultValue: 'Deleted “{{name}}”',
        name: team.name,
      }),
      undo,
    })
  }
  return (
    <Dialog
      open={show}
      onClose={onHide}
      aria-labelledby={titleId}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle id={titleId} sx={{ pb: 1, overflowWrap: 'anywhere' }}>
        {t('teamDelModal.title', {
          defaultValue: 'Delete “{{name}}”?',
          name: team.name,
        })}
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1 }}>
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          {t(
            'teamDelModal.detail',
            'Its rotations, results, buffs and enemy settings go with it.'
          )}
        </Typography>
        {!!versionIds.length && (
          <Also
            checked={withVersions}
            onChange={setWithVersions}
            detail={t(
              'teamDelModal.versionsDetail',
              'Else they stay as teams of their own.'
            )}
          >
            {t('teamDelModal.versions', {
              defaultValue_one: 'Delete its version too',
              defaultValue_other: 'Delete its {{count}} versions too',
              count: versionIds.length,
            })}
          </Also>
        )}
        {!!loadouts.length && (
          <Also
            checked={withLoadouts}
            onChange={setWithLoadouts}
            detail={loadouts
              .map(({ characterKey }) => characterName(characterKey))
              .join(', ')}
          >
            {t(
              'teamDelModal.loadouts',
              'Delete the loadouts that no other team uses'
            )}
          </Also>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={onHide}>
          {t('ui:cancel', 'Cancel')}
        </Button>
        <Button autoFocus variant="contained" color="error" onClick={onDelete}>
          {t('ui:delete')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function Also({
  checked,
  onChange,
  detail,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  detail: string
  children: ReactNode
}) {
  return (
    <Box
      component="label"
      sx={{ display: 'flex', alignItems: 'flex-start', cursor: 'pointer' }}
    >
      <Checkbox
        size="small"
        checked={checked}
        onChange={(_, checked) => onChange(checked)}
        sx={{ p: 0.25, ml: -0.25, mr: 1 }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, lineHeight: '24px' }}>
          {children}
        </Typography>
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          {detail}
        </Typography>
      </Box>
    </Box>
  )
}
