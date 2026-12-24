import { NumberInputLazy } from '@genshin-optimizer/common/ui'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import { Box, IconButton } from '@mui/material'
import type { ReactNode } from 'react'
import { controlSx, numSx } from '../../../../TeamOptimize/ui'

/** A substat's rolls: typed, or one more or less at a time */
export function RollsField({
  rolls,
  label,
  over,
  disabled,
  onChange,
}: {
  rolls: number
  label: string
  /** More than the artifacts can hold */
  over: boolean
  disabled: boolean
  onChange: (rolls: number) => void
}) {
  const shown = Number.parseFloat(rolls.toFixed(2))
  const button = (step: number, icon: ReactNode) => (
    <IconButton
      size="small"
      aria-label={`${label} ${step > 0 ? '+1' : '−1'}`}
      disabled={disabled || (step < 0 && shown <= 0)}
      onClick={() => onChange(Math.max(0, rolls + step))}
      sx={{
        p: 0.375,
        borderRadius: 1,
        color: 'text.secondary',
        '&:hover': { color: 'text.primary' },
      }}
    >
      {icon}
    </IconButton>
  )
  return (
    <Box
      sx={(theme) => ({
        ...controlSx(theme),
        display: 'flex',
        alignItems: 'center',
        px: 0.25,
        '&:focus-within': {
          boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}`,
        },
        ...(over && {
          boxShadow: `inset 0 0 0 1px ${theme.palette.warning.main}`,
        }),
      })}
    >
      {button(-1, <RemoveIcon sx={{ fontSize: 16 }} />)}
      <NumberInputLazy
        float
        size="small"
        value={shown}
        disabled={disabled}
        onChange={(v) => v !== shown && onChange(v)}
        inputProps={{ min: 0, max: 99, 'aria-label': label }}
        sx={{
          flex: 1,
          '& .MuiInputBase-root': { height: 28 },
          '& .MuiOutlinedInput-notchedOutline': { border: 0 },
          '& .MuiInputBase-input': {
            p: 0,
            textAlign: 'center',
            fontSize: 13.5,
            fontWeight: 600,
            ...numSx,
          },
        }}
      />
      {button(1, <AddIcon sx={{ fontSize: 16 }} />)}
    </Box>
  )
}
