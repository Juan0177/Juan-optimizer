import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha } from '@mui/material'
import { focusSx, quickSx, tokens } from '../TeamOptimize/ui'

/** A button that shows a choice, in the look of a form field */
export const fieldSx = {
  minWidth: 0,
  height: 36,
  px: 1.25,
  borderRadius: tokens.radius.control,
  justifyContent: 'flex-start',
  textAlign: 'left',
  fontSize: 13.5,
  fontWeight: 600,
  color: 'text.primary',
  bgcolor: alpha(giTokens.parchment, 0.04),
  boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
  ...quickSx,
  ...focusSx,
  '&:hover': { bgcolor: alpha(giTokens.parchment, 0.09) },
  '& .MuiButton-startIcon': { ml: 0, mr: 1, color: 'text.secondary' },
  '& .MuiButton-endIcon': { ml: 'auto', mr: 0, pl: 1, color: 'text.secondary' },
  '& .MuiButton-endIcon .MuiSvgIcon-root': { fontSize: 18 },
} as const

export const ellipsisSx = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const
