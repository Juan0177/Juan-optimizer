import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import {
  alpha,
  Box,
  ButtonBase,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from '@mui/material'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/** A frame setting in the summary (opens the timing inspector; without `onClick`, shown only) */
export function SettingChip({
  label,
  value,
  edited,
  onClick,
  tip,
  menuOpen,
}: {
  label: string
  value: string
  edited: boolean
  onClick?: (event: ReactMouseEvent<HTMLElement>) => void
  /** What it is, on hover or focus */
  tip?: string
  menuOpen?: boolean
}) {
  const chip = (
    <ButtonBase
      onClick={onClick}
      aria-haspopup={menuOpen === undefined ? undefined : 'menu'}
      aria-expanded={menuOpen}
      aria-disabled={!onClick || undefined}
      disabled={!onClick && !tip}
      disableRipple={!onClick}
      sx={(theme) => ({
        cursor: onClick ? 'pointer' : 'default',
        gap: 0.75,
        px: 1,
        py: 0.375,
        borderRadius: 1.25,
        fontSize: 12.5,
        color: 'text.secondary',
        border: `1px solid ${
          edited
            ? alpha(theme.palette.primary.main, 0.5)
            : alpha(theme.palette.text.primary, 0.12)
        }`,
        '&:hover': { color: 'text.primary' },
      })}
    >
      {label}
      <Box
        component="span"
        sx={{
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          color: edited ? 'primary.main' : 'text.primary',
        }}
      >
        {value}
      </Box>
    </ButtonBase>
  )
  return tip ? (
    <Tooltip title={menuOpen ? '' : tip} arrow describeChild>
      {chip}
    </Tooltip>
  ) : (
    chip
  )
}

/** The frequency controls which repeats try Q. The written action controls readiness. */
export function BurstCadenceChip({
  name,
  automatic,
  fixed,
  every,
  onChange,
}: {
  name: string
  automatic: boolean
  fixed?: number
  /** The frequency measured for this preview. Missing while measuring. */
  every?: number
  onChange?: (every: number | undefined) => void
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement>()
  const label = t('teamOpt.writer.burstOf', {
    defaultValue: '{{name}} Burst',
    name,
  })
  const auto = t('teamOpt.writer.burstAutoShort', 'Auto')
  const frequency = (n: number) =>
    n <= 0
      ? t('teamOpt.kqm.calc.unused', 'Unused')
      : n === 1
        ? t('teamOpt.kqm.calc.burstEvery1', 'Every')
        : n === 2
          ? t('teamOpt.kqm.calc.burstEvery2', 'Every 2nd')
          : n === 3
            ? t('teamOpt.kqm.calc.burstEvery3', 'Every 3rd')
            : t('teamOpt.kqm.calc.burstEveryN', {
                defaultValue: 'Every {{n}}th',
                n,
              })
  const value = !automatic
    ? t('teamOpt.writer.burstAsWritten', 'As written')
    : fixed !== undefined
      ? t('teamOpt.writer.burstFixedValue', {
          defaultValue: 'Fixed · {{frequency}}',
          frequency: frequency(Math.round(fixed)),
        })
      : every === undefined
        ? auto
        : t('teamOpt.writer.burstAutoValue', {
            defaultValue: 'Auto · {{frequency}}',
            frequency: frequency(Math.round(every)),
          })
  const rule = t(
    'teamOpt.writer.burstRule',
    'Auto usually schedules Q every rotation and Q? every second rotation. A fixed frequency changes when to try the Burst. Q still waits until ready. Q? skips if unavailable.'
  )
  return (
    <>
      <SettingChip
        label={label}
        value={value}
        edited={automatic && fixed !== undefined}
        menuOpen={onChange ? !!anchor : undefined}
        onClick={
          onChange ? (event) => setAnchor(event.currentTarget) : undefined
        }
        tip={
          !automatic
            ? t(
                'teamOpt.writer.burstManualEr',
                'Switch to Automatic ER to set the Burst frequency.'
              )
            : rule
        }
      />
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(undefined)}
        MenuListProps={{ 'aria-label': label }}
        slotProps={{ paper: { sx: { width: 276 } } }}
      >
        {[undefined, 1, 2, 3].map((n) => {
          const selected = n === fixed
          return (
            <MenuItem
              key={n ?? 'auto'}
              role="menuitemradio"
              aria-checked={selected}
              selected={selected}
              onClick={() => {
                setAnchor(undefined)
                if (!selected) onChange?.(n)
              }}
              sx={{ gap: 1, fontSize: 14 }}
            >
              <CheckRoundedIcon
                sx={{
                  fontSize: 17,
                  visibility: selected ? 'visible' : 'hidden',
                }}
              />
              {n === undefined
                ? t(
                    'teamOpt.writer.burstAutoOption',
                    'Auto · Follow the rotation'
                  )
                : n === 1
                  ? t('teamOpt.writer.burstEveryRotation', 'Every rotation')
                  : frequency(n)}
            </MenuItem>
          )
        })}
        <Box
          component="li"
          role="presentation"
          sx={{ px: 2, pt: 1, mt: 0.5, borderTop: 1, borderColor: 'divider' }}
        >
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ fontSize: 12.5 }}
          >
            {t(
              'teamOpt.writer.burstScope',
              'Updates the saved rotation and draft'
            )}
          </Typography>
        </Box>
      </Menu>
    </>
  )
}
