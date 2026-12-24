import { DropdownButton, NumberInputLazy } from '@genshin-optimizer/common/ui'
import { Box, Button, InputAdornment, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * A level on one line: typed, with its ascension's highest (a click switches it, at a level two
 * ascensions share), and a menu of the usual ones
 */
export function LevelFields({
  id,
  label,
  level,
  max,
  highest,
  onLevel,
  onAscend,
  ascendLabel,
  disabled = false,
  children,
}: {
  /** The menu button's id */
  id: string
  label: string
  level: number
  /** The most it can be at its ascension */
  max: number
  /** The most it can be at all */
  highest: number
  onLevel: (level: number) => void
  /** Switches the ascension: only at a level that two of them share */
  onAscend?: () => void
  ascendLabel: string
  disabled?: boolean
  /** The usual levels, as menu items */
  children: ReactNode
}) {
  const { t } = useTranslation('ui')
  return (
    <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 0.5 }}>
      <NumberInputLazy
        size="small"
        fullWidth
        value={level}
        onChange={(value) => {
          if (value !== level) onLevel(value || 1)
        }}
        disabled={disabled}
        label={label}
        inputProps={{ min: 1, max: highest }}
        InputProps={{
          sx: {
            pr: 0.75,
            '& input': {
              minWidth: 25,
              px: 1,
              fontVariantNumeric: 'tabular-nums',
            },
          },
          endAdornment: (
            <InputAdornment position="end" sx={{ ml: 0 }}>
              {onAscend && !disabled ? (
                <Button
                  size="small"
                  color="inherit"
                  onClick={onAscend}
                  aria-label={ascendLabel}
                  sx={{ minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
                >
                  / {max}
                </Button>
              ) : (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  / {max}
                </Typography>
              )}
            </InputAdornment>
          ),
        }}
      />
      <DropdownButton
        id={id}
        size="small"
        title={null}
        aria-label={t('selectlevel')}
        disabled={disabled}
        variant="outlined"
        color="inherit"
        sx={{
          minWidth: 32,
          px: 0.5,
          borderColor: 'divider',
          '& .MuiButton-endIcon': { m: 0, color: 'text.secondary' },
        }}
      >
        {children}
      </DropdownButton>
    </Box>
  )
}
