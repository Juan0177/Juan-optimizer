import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useSimText } from '@genshin-optimizer/gi/i18n'
import { giTokens } from '@genshin-optimizer/gi/theme'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import {
  alpha,
  Box,
  ButtonBase,
  Chip,
  Popover,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { characterPartSuggestions } from './kqmVersionCombos'
import { MemberAvatar } from './MemberAvatar'
import { mono } from './RotationInline'
import { laneColor } from './RotationTimeline'
import { focusSx, hairline, quickSx, tokens, type } from './ui'

/** What an added character does in the rotations made from the team's: a pill, opened to change it */
export function ComboPartPill({
  characterKey,
  name,
  part,
  own,
  familyHint,
  canBeMain,
  disabled,
  onChange,
}: {
  characterKey: CharacterKey
  name: string
  part: string
  /** Written by hand */
  own: boolean
  familyHint?: string
  /** The main DPS can be swapped out for it */
  canBeMain: boolean
  disabled: boolean
  onChange: (part: string) => void
}) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const warning = useMemo(
    () =>
      part.trim()
        ? parseRotation(`${name} ${part}`, [{ characterKey, name }]).warnings[0]
        : undefined,
    [characterKey, name, part]
  )
  const suggestions = useMemo(
    () =>
      anchor
        ? characterPartSuggestions(characterKey, {
            familyHint,
            includeMain: canBeMain,
          })
        : [],
    [anchor, characterKey, familyHint, canBeMain]
  )
  const gold = own || !!anchor
  return (
    <>
      <Tooltip
        arrow
        title={t(
          'teamOpt.versions.editCharAction',
          'Auto-filled rotation step — click to change'
        )}
      >
        <ButtonBase
          disabled={disabled}
          onClick={(e) => setAnchor(e.currentTarget)}
          aria-haspopup="dialog"
          aria-label={t(
            'teamOpt.versions.actionsOf',
            'Rotation actions for {{name}}',
            { name }
          )}
          sx={{
            ...focusSx,
            ...quickSx,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.25,
            height: 26,
            minWidth: 0,
            maxWidth: 120,
            pl: 0.875,
            pr: 0.375,
            borderRadius: tokens.radius.pill,
            border: hairline,
            borderColor: warning
              ? 'warning.main'
              : gold
                ? alpha(giTokens.gold, 0.5)
                : tokens.hairlineStrong,
            bgcolor: gold ? alpha(giTokens.gold, 0.12) : tokens.inset,
            color: warning
              ? 'warning.main'
              : gold
                ? giTokens.goldLight
                : 'text.secondary',
            fontFamily: mono,
            fontSize: 11.5,
            fontWeight: 600,
          }}
        >
          <Box
            component="span"
            sx={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {part.trim() || 'E Q'}
          </Box>
          <KeyboardArrowDownRoundedIcon
            sx={{ fontSize: 14, opacity: 0.7, flexShrink: 0 }}
          />
        </ButtonBase>
      </Tooltip>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.75,
              p: 1.5,
              width: 280,
              maxWidth: 'calc(100vw - 24px)',
              bgcolor: tokens.raised,
              border: hairline,
              backgroundImage: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.25,
            },
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <MemberAvatar characterKey={characterKey} size={22} />
          <Typography
            sx={(theme) => ({
              fontSize: 13.5,
              fontWeight: 650,
              color: laneColor(theme, characterKey),
              flex: 1,
            })}
          >
            {name}
          </Typography>
          <Typography sx={{ ...type.label, fontSize: 11.5 }}>
            {t('teamOpt.versions.rotationStep', 'Action step')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {suggestions.map((suggestion) => {
            const isOn = part.trim() === suggestion
            return (
              <Chip
                key={suggestion}
                size="small"
                label={suggestion}
                variant={isOn ? 'filled' : 'outlined'}
                color={isOn ? 'primary' : 'default'}
                onClick={() => {
                  onChange(suggestion)
                  setAnchor(null)
                }}
                sx={{ height: 26, fontFamily: mono, fontSize: 12 }}
              />
            )
          })}
        </Box>
        <TextField
          size="small"
          fullWidth
          value={part}
          placeholder="E Q"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setAnchor(null)
          }}
          error={!!warning}
          helperText={warning && simText(warning)}
          inputProps={{
            'aria-label': t(
              'teamOpt.versions.actionsOf',
              'Rotation actions for {{name}}',
              { name }
            ),
            spellCheck: false,
          }}
          sx={{
            '& .MuiInputBase-input': {
              fontFamily: mono,
              fontSize: { xs: 16, sm: 12.5 },
              py: 0.75,
            },
          }}
        />
      </Popover>
    </>
  )
}
