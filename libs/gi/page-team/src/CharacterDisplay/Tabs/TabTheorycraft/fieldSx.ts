import type { Theme } from '@mui/material'
import { controlSx, numSx } from '../../../TeamOptimize/ui'

/** A number typed in a row of the build */
export const fieldSx = (theme: Theme) => ({
  minWidth: 0,
  '& .MuiInputBase-root': { ...controlSx(theme), px: 0.75, width: '100%' },
  '& .MuiOutlinedInput-notchedOutline': { border: 0 },
  '& .MuiInputBase-input': { ...numSx, p: 0, textAlign: 'right' },
  '& .MuiInputAdornment-root': {
    m: 0,
    '& .MuiTypography-root': { fontSize: 13, color: 'text.secondary' },
  },
})

/** A menu in a row of the build */
export const rowMenuSx = {
  height: 32,
  minWidth: 0,
  px: 1,
  py: 0,
  fontSize: 13.5,
  fontWeight: 550,
  justifyContent: 'space-between',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  '& .MuiButton-endIcon': { m: 0, color: 'text.secondary' },
} as const
