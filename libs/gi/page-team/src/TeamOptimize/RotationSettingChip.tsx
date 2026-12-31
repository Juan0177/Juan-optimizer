import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import LinkRoundedIcon from '@mui/icons-material/LinkRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Menu,
  MenuItem,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_SWAP_FRAMES,
  FramesInput,
  type RotationTimingSettings,
  seconds,
  swapFramesToPing,
  timingPing,
  withPing,
  withSwapFrames,
} from './RotationTiming'
import { type } from './ui'

export function SettingChip({
  label,
  value,
  edited,
  onClick,
  tip,
  menuOpen,
  dialogOpen,
}: {
  label: string
  value: string
  edited: boolean
  onClick?: (event: ReactMouseEvent<HTMLElement>) => void
  /** What it is, on hover or focus */
  tip?: string
  menuOpen?: boolean
  dialogOpen?: boolean
}) {
  const chip = (
    <ButtonBase
      onClick={onClick}
      aria-haspopup={
        dialogOpen !== undefined
          ? 'dialog'
          : menuOpen !== undefined
            ? 'menu'
            : undefined
      }
      aria-expanded={dialogOpen ?? menuOpen}
      aria-disabled={!onClick || undefined}
      disabled={!onClick && !tip}
      disableRipple={!onClick}
      sx={(theme) => ({
        cursor: onClick ? 'pointer' : 'default',
        gap: 0.75,
        px: 1,
        py: 0.375,
        minHeight: dialogOpen !== undefined ? 30 : undefined,
        borderRadius: 1,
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

export function SwapTimeChip({
  timing,
  setTiming,
  compact,
}: {
  timing: RotationTimingSettings
  setTiming: (setting: RotationTimingSettings) => void
  compact?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement>()
  const swap = timing.swapFrames ?? DEFAULT_SWAP_FRAMES
  const ping = timingPing(timing)
  const pingLabel = t('teamOpt.frames.ping', 'Ping')
  const swapLabel = t('teamOpt.frames.swapTime', 'Swap time')
  const edited = timing.swapFrames !== undefined
  return (
    <>
      <SettingChip
        label={pingLabel}
        value={compact ? `${ping} ms` : `${ping} ms · ${swap} f`}
        edited={edited}
        dialogOpen={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget)}
      />
      <Popover
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{
          role: 'dialog',
          'aria-label': t('teamOpt.frames.connection', 'Ping and swap time'),
          sx: { width: 304, p: 2, mt: 0.75 },
        }}
      >
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'end',
            gap: 1,
          }}
        >
          <Box>
            <Typography sx={{ ...type.body, mb: 0.75 }}>{pingLabel}</Typography>
            <FramesInput
              large
              unit="ms"
              value={ping}
              defaultValue={swapFramesToPing(DEFAULT_SWAP_FRAMES)}
              min={0}
              onChange={(v) => setTiming(withPing(timing, v))}
              label={pingLabel}
            />
          </Box>
          <LinkRoundedIcon sx={{ color: 'text.secondary', mb: 0.5 }} />
          <Box sx={{ justifySelf: 'end', width: 104 }}>
            <Typography sx={{ ...type.body, mb: 0.75 }}>{swapLabel}</Typography>
            <FramesInput
              large
              value={swap}
              defaultValue={DEFAULT_SWAP_FRAMES}
              min={0}
              onChange={(v) => setTiming(withSwapFrames(timing, v))}
              label={swapLabel}
            />
          </Box>
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            mt: 1.5,
          }}
        >
          <Typography sx={type.label}>
            {t('teamOpt.frames.perSwap', {
              defaultValue: '{{time}} s per swap',
              time: seconds(swap),
            })}
          </Typography>
          <Button
            size="small"
            color="inherit"
            disabled={!edited}
            onClick={() =>
              setTiming(withSwapFrames(timing, DEFAULT_SWAP_FRAMES))
            }
          >
            {t('teamOpt.frames.useKqmSwap', 'KQM default · 12 f')}
          </Button>
        </Box>
        <Box
          component="details"
          sx={{
            ...type.label,
            mt: 1,
            '& summary': { cursor: 'pointer', mb: 0.5 },
          }}
        >
          <summary>{t('teamOpt.frames.swapRule', 'How swaps work')}</summary>
          {t(
            'teamOpt.frames.swapHelp',
            'Swap time is about twice your ping. After arrival, the next swap has a separate 60 f cooldown.'
          )}
        </Box>
      </Popover>
    </>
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
                'Switch to Automatic ER to set the Burst frequency, or write it: Q[every=2].'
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
