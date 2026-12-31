import { cleanNotes } from '@genshin-optimizer/gi/share-picture'
import UndoRoundedIcon from '@mui/icons-material/UndoRounded'
import {
  Box,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Switch,
  TextField,
  Tooltip,
} from '@mui/material'
import { useEffect, useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Edited notes, while the page is open: by whose they are and the ones they were made from */
const editedNotes = new Map<string, string>()

/** How long typing pauses before the picture is drawn with it */
const PAUSE = 300

/**
 * A picture's notes: `automatic` until they are edited. An edit is for the run it was made for:
 * another one's notes start from its own.
 */
export function usePictureNotes(id: string, automatic: string) {
  const key = `${id}\n${automatic}`
  const [, changed] = useReducer((n: number) => n + 1, 0)
  const text = editedNotes.get(key) ?? automatic
  const [drawn, setDrawn] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(text), PAUSE)
    return () => clearTimeout(timer)
  }, [text])
  return {
    text,
    edited: text !== automatic,
    /** as the picture has them */
    drawn: cleanNotes(drawn),
    /** none: back to the automatic ones */
    edit: (next: string | undefined) => {
      if (next === undefined || next === automatic) editedNotes.delete(key)
      else editedNotes.set(key, next)
      changed()
    },
    /** on the picture now, typing over */
    settle: () => setDrawn(text),
  }
}

/** What a picture says that is the player's to choose: the team's name or not, its notes if any */
export function PictureWords({
  name,
  onName,
  notes,
}: {
  name: boolean
  onName: (shown: boolean) => void
  notes?: ReturnType<typeof usePictureNotes>
}) {
  const { t } = useTranslation('ui')
  const reset = t('sharePicture.notesReset', 'Back to the automatic notes')
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: { xs: 'wrap', sm: 'nowrap' },
        alignItems: 'center',
        columnGap: 2,
        rowGap: 1.25,
      }}
    >
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={name}
            onChange={(_, shown) => onName(shown)}
          />
        }
        label={t('sharePicture.name', 'Team name')}
        sx={{
          m: 0,
          gap: 0.75,
          minHeight: 36,
          flexShrink: 0,
          '& .MuiFormControlLabel-label': { fontSize: 14, fontWeight: 550 },
        }}
      />
      {notes && (
        <TextField
          fullWidth
          multiline
          maxRows={4}
          size="small"
          label={t('sharePicture.notes', 'Notes')}
          placeholder={t('sharePicture.notesNone', 'None on the picture')}
          value={notes.text}
          onChange={(e) => notes.edit(e.target.value)}
          onBlur={notes.settle}
          InputLabelProps={{ shrink: true }}
          inputProps={{ maxLength: 600 }}
          InputProps={{
            endAdornment: notes.edited && (
              <InputAdornment position="end">
                <Tooltip title={reset}>
                  <IconButton
                    size="small"
                    edge="end"
                    aria-label={reset}
                    onClick={() => notes.edit(undefined)}
                  >
                    <UndoRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </InputAdornment>
            ),
          }}
          sx={{ '& .MuiInputBase-input': { fontSize: { md: 14 } } }}
        />
      )}
    </Box>
  )
}
