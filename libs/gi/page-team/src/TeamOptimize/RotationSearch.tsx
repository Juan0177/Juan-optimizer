import { giTokens } from '@genshin-optimizer/gi/theme'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import { alpha, Box, Button, ButtonBase, Tooltip } from '@mui/material'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotationSearchDialog } from './RotationSearchDialog'
import type { FoundOpener } from './rotationSearchRun'
import { focusSx, quickSx, tokens } from './ui'
import type { RotationSearchInput } from './useRotationSearch'

/**
 * Opens a tab's rotation search (`RotationSearchDialog`): with a rotation written or none, and
 * whether or not builds were found before
 */
export function RotationSearchButton({
  onUse,
  compact,
  disabled,
  children,
  ...input
}: RotationSearchInput & {
  onUse: (text: string, opener?: FoundOpener) => void
  /** On the rotation's line: a pill like its other settings */
  compact?: boolean
  disabled?: boolean
  /** Shown instead of the button */
  children?: (open: () => void) => ReactNode
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const label = t('teamOpt.search.rotations', 'Search rotations')
  const button = {
    disabled,
    onClick: () => setOpen(true),
  }
  return (
    <>
      {children?.(button.onClick) ?? (
        <Tooltip
          arrow
          placement="top"
          title={
            <Box component="span" sx={{ display: 'block' }}>
              <Box component="strong" sx={{ display: 'block' }}>
                {t('teamOpt.search.findBest', 'Find the best rotation')}
              </Box>
              {t(
                'teamOpt.search.findBestTip',
                'Pick your main DPS: it plays thousands of rotations for the team, yours included, and finds builds for the best few.'
              )}
            </Box>
          }
        >
          <span>
            {compact ? (
              <ButtonBase
                {...button}
                sx={{
                  ...quickSx,
                  ...focusSx,
                  height: 28,
                  px: 0.875,
                  gap: 0.5,
                  borderRadius: 999,
                  border: '1px solid transparent',
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  color: 'text.primary',
                  '&:hover': {
                    bgcolor: alpha(giTokens.parchment, 0.05),
                    borderColor: tokens.hairlineStrong,
                  },
                  '&.Mui-disabled': { opacity: 0.5 },
                }}
              >
                <AutoFixHighIcon sx={{ fontSize: 15, color: tokens.gold }} />
                {label}
              </ButtonBase>
            ) : (
              <Button
                {...button}
                size="small"
                color="inherit"
                startIcon={
                  <AutoFixHighIcon sx={{ fontSize: '15px !important' }} />
                }
                sx={{
                  fontSize: 12.5,
                  whiteSpace: 'nowrap',
                  color: 'text.secondary',
                }}
              >
                {label}
              </Button>
            )}
          </span>
        </Tooltip>
      )}
      {open && (
        <RotationSearchDialog
          {...input}
          onClose={() => setOpen(false)}
          onUse={(text, opener) => {
            onUse(text, opener)
            setOpen(false)
          }}
        />
      )}
    </>
  )
}
