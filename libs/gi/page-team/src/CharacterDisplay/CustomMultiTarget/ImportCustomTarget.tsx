import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { CustomMultiTarget } from '@genshin-optimizer/gi/db'
import { validateCustomMultiTarget } from '@genshin-optimizer/gi/db'
import { Box, Button, TextField, Typography } from '@mui/material'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  DialogHead,
  floatSx,
  stackedBackdrop,
} from '../../TeamOptimize/OptionTile'
import { tokens, type } from '../../TeamOptimize/ui'

/** A custom target pasted as text (what "Copy" in a target's editor gives) */
export function ImportCustomTarget({
  onImport,
  onClose,
}: {
  onImport: (target: CustomMultiTarget) => void
  onClose: () => void
}) {
  const { t } = useTranslation('loadout')
  const navigate = useNavigate()
  const titleId = useId()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<'invalid' | 'team'>()

  const importText = () => {
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      setProblem('invalid')
      return
    }
    const target = validateCustomMultiTarget(data)
    if (target) onImport(target)
    else
      setProblem(
        data && typeof data === 'object' && 'loadoutData' in data
          ? 'team'
          : 'invalid'
      )
  }
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'sm' }}
      slotProps={stackedBackdrop}
      aria-labelledby={titleId}
    >
      <CardThemed sx={floatSx}>
        <DialogHead
          title={
            <span id={titleId}>
              {t('mTargetImport.heading', 'Import a target')}
            </span>
          }
          onClose={onClose}
        />
        <Box
          sx={{
            p: tokens.pad,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.25,
          }}
        >
          <Typography sx={type.label}>
            {t(
              'mTargetImport.about',
              'Paste the text of a target someone shared, or one from a KQM guide.'
            )}
          </Typography>
          <TextField
            fullWidth
            autoFocus
            multiline
            rows={6}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setProblem(undefined)
            }}
            placeholder='{"name": …, "targets": […]}'
            error={!!problem}
            helperText={
              problem === 'team'
                ? t('mTargetImport.isTeam', 'This is a team, not a target.')
                : problem === 'invalid' &&
                  t('mTargetImport.notTarget', 'This is not a target’s text.')
            }
            inputProps={{
              'aria-label': t('mTargetImport.label'),
              spellCheck: false,
            }}
            sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 13 } }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            {problem === 'team' && (
              <Button
                color="inherit"
                variant="outlined"
                onClick={() =>
                  navigate('/teams', {
                    state: { openImportModal: true, teamData: text },
                  })
                }
              >
                {t('mTargetImport.importTeam', 'Import it as a team')}
              </Button>
            )}
            <Button
              variant="contained"
              disabled={!text.trim() || !!problem}
              onClick={importText}
            >
              {t('mTargetImport.import')}
            </Button>
          </Box>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}
