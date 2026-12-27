import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import { Box, Button, TextField, Typography } from '@mui/material'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { memberNamesOf } from './memberNames'
import { mono } from './RotationInline'
import { insertWord, WriterQuickRow } from './RotationWriter'
import { applySavedRotation } from './rotationReplay'
import {
  kqmRotationId,
  setWrittenRotation,
  writtenRotationOf,
} from './rotationStore'
import { hairline, type } from './ui'

/**
 * A rotation and its first rotation to edit, as the writer's boxes: the members' names and the
 * action words a click away (into the box last in focus), what does not read in amber under them
 */
export function RotationFields({
  names,
  value,
  disabled,
  onChange,
}: {
  /** the team's members, as their names are written */
  names: RotationMember[]
  value: { text: string; opener: string }
  disabled?: boolean
  onChange: (value: { text: string; opener: string }) => void
}) {
  const { t } = useTranslation('page_team')
  const loopRef = useRef<HTMLTextAreaElement>(null)
  const openerRef = useRef<HTMLTextAreaElement>(null)
  const [target, setTarget] = useState<'loop' | 'opener'>('loop')
  const warnings = useMemo(() => {
    const opener = value.opener.trim()
      ? parseRotation(value.opener, names).warnings
      : []
    return [
      ...(value.text.trim()
        ? []
        : [
            t(
              'teamOpt.versions.noRotation',
              'No rotation: there are no attacks to run until one is written.'
            ),
          ]),
      ...parseRotation(value.text, names).warnings,
      ...opener,
    ]
  }, [value, names, t])
  const field = {
    '& .MuiInputBase-input': {
      fontFamily: mono,
      fontSize: 13,
      lineHeight: 1.6,
    },
  }
  const openerLabel = t('teamOpt.writer.opener', 'First rotation only')
  return (
    <Box>
      <TextField
        fullWidth
        multiline
        minRows={2}
        maxRows={6}
        value={value.text}
        disabled={disabled}
        inputRef={loopRef}
        onFocus={() => setTarget('loop')}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        inputProps={{
          'aria-label': t('teamOpt.versions.rotationTitle', 'Rotation'),
          spellCheck: false,
        }}
        sx={field}
      />
      <TextField
        fullWidth
        size="small"
        multiline
        maxRows={3}
        label={openerLabel}
        placeholder={t(
          'teamOpt.versions.openerNone',
          'None: the first rotation plays as the others'
        )}
        InputLabelProps={{ shrink: true }}
        value={value.opener}
        disabled={disabled}
        inputRef={openerRef}
        onFocus={() => setTarget('opener')}
        onChange={(e) => onChange({ ...value, opener: e.target.value })}
        inputProps={{ spellCheck: false }}
        sx={{ ...field, mt: 2 }}
      />
      <Box sx={{ mt: 1 }}>
        <WriterQuickRow
          members={names}
          into={target === 'opener' ? openerLabel : undefined}
          onInsert={(word) =>
            target === 'opener'
              ? insertWord(openerRef.current, value.opener, word, (opener) =>
                  onChange({ ...value, opener })
                )
              : insertWord(loopRef.current, value.text, word, (text) =>
                  onChange({ ...value, text })
                )
          }
        />
      </Box>
      {warnings.length > 0 && (
        <Typography sx={{ ...type.label, mt: 0.75, color: 'warning.main' }}>
          {warnings.slice(0, 2).join(' · ')}
        </Typography>
      )}
    </Box>
  )
}

/** A team's KQM rotation edited in the versions list: saved, it is used and runs again */
export function VersionRotationEditor({
  teamId,
  onClose,
  onSaved,
}: {
  teamId: string
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation('page_team')
  const { i18n } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const rid = kqmRotationId(teamId)
  const [saved] = useState(() => {
    const { text, opener } = writtenRotationOf(database, rid)
    return { text, opener }
  })
  const [value, setValue] = useState(saved)
  const names = useMemo(
    () => memberNamesOf(teamOptMembers(database, teamId), i18n, gender),
    [database, teamId, i18n, gender]
  )
  const changed = value.text !== saved.text || value.opener !== saved.opener
  return (
    <Box sx={{ px: 1.5, pt: 1.25, pb: 1.5, borderTop: hairline }}>
      <RotationFields names={names} value={value} onChange={setValue} />
      <Box
        sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1.5 }}
      >
        <Button size="small" color="inherit" onClick={onClose}>
          {t('teamOpt.versions.cancel', 'Cancel')}
        </Button>
        <Button
          size="small"
          variant="contained"
          disabled={!changed || !value.text.trim()}
          endIcon={<ArrowForwardIcon />}
          sx={giCtaSx}
          onClick={() => {
            setWrittenRotation(database, rid, value)
            applySavedRotation(database, teamId, { kqm: true, i18n, gender })
            onSaved()
          }}
        >
          {t('teamOpt.versions.saveRun', 'Save and run')}
        </Button>
      </Box>
    </Box>
  )
}
