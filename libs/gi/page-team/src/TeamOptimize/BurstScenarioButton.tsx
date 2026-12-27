import { burstMembers } from '@genshin-optimizer/engine/optimizers/rotation'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded'
import { alpha, Box, Button, ButtonBase, Tooltip } from '@mui/material'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type BurstScenarioActions,
  BurstScenarioDialog,
} from './BurstScenarioDialog'
import { focusSx, quickSx, tokens } from './ui'
import type { BurstScenarioInput } from './useBurstScenarios'

/** Opens a tab's Burst scenarios (`BurstScenarioDialog`), whether or not builds were found before */
export function BurstScenarioButton({
  onUse,
  compact,
  disabled,
  ...input
}: BurstScenarioInput &
  BurstScenarioActions & {
    /** On the rotation's line: a pill like its other settings */
    compact?: boolean
    disabled?: boolean
  }) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const { text, names } = input
  const isWritten = !!text.trim()
  const hasBursts = useMemo(
    () => isWritten && burstMembers({ text, names }).length > 0,
    [isWritten, text, names]
  )
  const label = t('teamOpt.bursts.title', 'Burst scenarios')
  const button = {
    disabled: disabled || !hasBursts,
    onClick: () => setOpen(true),
  }
  return (
    <>
      <Tooltip
        arrow
        placement="top"
        title={
          <Box component="span" sx={{ display: 'block' }}>
            <Box component="strong" sx={{ display: 'block' }}>
              {t('teamOpt.bursts.tipTitle', 'How often to use each Burst')}
            </Box>
            {!isWritten
              ? t(
                  'teamOpt.bursts.tipNoText',
                  'Write a rotation first: its Bursts are what is compared.'
                )
              : !hasBursts
                ? t(
                    'teamOpt.bursts.tipNoBurst',
                    'Nobody uses their Burst in this rotation.'
                  )
                : t(
                    'teamOpt.bursts.tip',
                    'Compares every rotation, every 2nd, every 3rd and never for each character, with the builds and Energy Recharge each way needs, and shows which does the most DPS.'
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
              <CompareArrowsRoundedIcon
                sx={{ fontSize: 16, color: 'text.secondary' }}
              />
              {label}
            </ButtonBase>
          ) : (
            <Button
              {...button}
              size="small"
              color="inherit"
              startIcon={
                <CompareArrowsRoundedIcon
                  sx={{ fontSize: '16px !important' }}
                />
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
      {open && <BurstScenarioDialog {...input} onClose={close} onUse={onUse} />}
    </>
  )
}
