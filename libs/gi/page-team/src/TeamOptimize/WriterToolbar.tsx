import { giTokens } from '@genshin-optimizer/gi/theme'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded'
import type { Theme } from '@mui/material'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  IconButton,
  Tooltip,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import gcsimIcon from '../CharacterDisplay/Tabs/TabTheorycraft/gcsim.png'
import { focusSx, quickSx, tokens } from './ui'

/** gcsim's blue (its mascot's), for its import */
export const GCSIM_BLUE = '#5b9cf2'

/** gcsim's mascot, its head (the picture is cut at the shoulders) */
export function GcsimMark({ size = 20 }: { size?: number }) {
  return (
    <Box
      component="img"
      src={gcsimIcon}
      alt=""
      sx={{
        width: Math.round(size * 1.2),
        height: size,
        objectFit: 'cover',
        objectPosition: 'top',
        flexShrink: 0,
      }}
    />
  )
}

/**
 * Buttons side by side as one control: one outline, a hairline between them, the same height,
 * type and hover (plain ones too: "Copy from…")
 */
const groupSx = (theme: Theme) => ({
  display: 'inline-flex',
  alignItems: 'stretch',
  height: 32,
  borderRadius: '10px',
  border: `1px solid ${tokens.hairlineStrong}`,
  bgcolor: alpha(giTokens.parchment, 0.025),
  overflow: 'hidden',
  '& > *': { display: 'flex' },
  '& > * + *': { borderLeft: `1px solid ${tokens.hairline}` },
  '& .MuiButtonBase-root': {
    ...quickSx,
    height: '100%',
    minWidth: 0,
    px: 1.25,
    gap: 0.75,
    border: 0,
    borderRadius: 0,
    fontSize: 12.5,
    fontWeight: 600,
    letterSpacing: '0.005em',
    textTransform: 'none',
    whiteSpace: 'nowrap',
    color: 'text.secondary',
    bgcolor: 'transparent',
    '&:hover': {
      bgcolor: alpha(giTokens.parchment, 0.06),
      color: 'text.primary',
    },
    '&.Mui-disabled': { opacity: 0.42, color: 'text.secondary' },
    '&[aria-expanded="true"]': {
      color: 'primary.main',
      bgcolor: alpha(theme.palette.primary.main, 0.08),
    },
  },
  '& .MuiButton-startIcon': { m: 0 },
  '& .MuiButton-endIcon': { m: 0, ml: -0.25, mr: -0.5 },
  '& .MuiButton-startIcon svg, & .MuiButton-endIcon svg': {
    fontSize: '16px !important',
  },
  // (gcsim's import: its blue, the way in for a gcsim config)
  '& .MuiButtonBase-root.gcsim-import': {
    color: '#b9d4fb',
    bgcolor: alpha(GCSIM_BLUE, 0.13),
    pl: 0.75,
    '&:hover': { bgcolor: alpha(GCSIM_BLUE, 0.22), color: '#dbe9fd' },
    '&[aria-pressed="true"]': { bgcolor: alpha(GCSIM_BLUE, 0.26) },
  },
  // (phones: under one another, side by side their labels are cut)
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    width: '100%',
    height: 'auto',
    '& > * + *': { borderLeft: 0, borderTop: `1px solid ${tokens.hairline}` },
    '& .MuiButtonBase-root': { width: '100%', height: 32 },
  },
})

/** A group of the writer's buttons */
export function ToolbarGroup({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <Box role="group" aria-label={label} sx={groupSx}>
      {children}
    </Box>
  )
}

/** Opens a rotation search: in gold, so it is found beside the plain buttons around it */
export function RotationSearchButton({
  onClick,
  disabled,
  short = false,
  sx,
}: {
  onClick: () => void
  disabled?: boolean
  /** In one word, where there is little room */
  short?: boolean
  /** Its size, where its neighbours' is another */
  sx?: object
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip
      arrow
      describeChild
      placement="top"
      title={
        <Box component="span" sx={{ display: 'block' }}>
          <Box component="strong" sx={{ display: 'block' }}>
            {t('teamOpt.search.findBest', 'Find the best rotation')}
          </Box>
          {t(
            'teamOpt.search.findBestExact',
            'Pick your main DPS: it plays thousands of rotations for the team, yours included, works out how each good one begins, and lists the best with builds of their own and their exact DPS.'
          )}
        </Box>
      }
    >
      <span>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<AutoFixHighIcon />}
          aria-haspopup="dialog"
          aria-label={
            short
              ? t('teamOpt.search.rotations', 'Search rotations')
              : undefined
          }
          onClick={onClick}
          disabled={disabled}
          sx={{
            height: 30,
            px: 1.25,
            fontSize: 13,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            color: 'text.primary',
            borderColor: alpha(giTokens.gold, 0.45),
            bgcolor: alpha(giTokens.gold, 0.1),
            ...quickSx,
            ...focusSx,
            '&:hover': {
              borderColor: alpha(giTokens.gold, 0.75),
              bgcolor: alpha(giTokens.gold, 0.16),
            },
            '& .MuiButton-startIcon': { mr: 0.625 },
            '& .MuiButton-startIcon svg': {
              fontSize: 16,
              color: giTokens.gold,
            },
            ...sx,
          }}
        >
          {short
            ? t('teamOpt.search.start', 'Search')
            : t('teamOpt.search.rotations', 'Search rotations')}
        </Button>
      </span>
    </Tooltip>
  )
}

/** Import from gcsim: gcsim's mascot and blue, in a `ToolbarGroup` */
export function GcsimImportButton({
  onClick,
  open,
}: {
  onClick: () => void
  /** Its window is open */
  open?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <span>
      <ButtonBase
        className="gcsim-import"
        aria-haspopup="dialog"
        aria-pressed={!!open}
        onClick={onClick}
        sx={focusSx}
      >
        <GcsimMark size={20} />
        {t('teamOpt.gcsim.button', 'Import from gcsim')}
      </ButtonBase>
    </span>
  )
}

/** How to write it: the syntax sheet, as a "?" beside the groups */
export function SyntaxHelpButton({
  open,
  onClick,
}: {
  open: boolean
  onClick: () => void
}) {
  const { t } = useTranslation('page_team')
  const label = t('teamOpt.writer.syntaxTitle', 'How to write it')
  return (
    <Tooltip arrow title={label}>
      <IconButton
        aria-label={label}
        aria-expanded={open}
        aria-controls="rotation-syntax"
        onClick={onClick}
        sx={(theme) => ({
          ...quickSx,
          width: 32,
          height: 32,
          borderRadius: '10px',
          border: `1px solid ${open ? alpha(theme.palette.primary.main, 0.4) : tokens.hairlineStrong}`,
          color: open ? 'primary.main' : 'text.secondary',
          bgcolor: open
            ? alpha(theme.palette.primary.main, 0.1)
            : alpha(giTokens.parchment, 0.025),
          '&:hover': {
            bgcolor: alpha(giTokens.parchment, 0.06),
            color: 'text.primary',
          },
        })}
      >
        <HelpOutlineRoundedIcon sx={{ fontSize: 18 }} />
      </IconButton>
    </Tooltip>
  )
}
