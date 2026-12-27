import { giTokens } from '@genshin-optimizer/gi/theme'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import {
  alpha,
  Box,
  ButtonBase,
  Checkbox,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { focusSx, hairline, numSx, quickSx, tokens, type } from './ui'

export interface PillOption {
  value: string
  label: string
  icon?: string
  dim?: boolean
  /** Beside it, smaller: "default" */
  note?: string
}

/** The chosen ones as a pill names them: "C0–C2, C6", "Any, R1" */
export function chosenText(
  options: readonly PillOption[],
  values: readonly string[]
) {
  const runs: string[][] = []
  const isNumbered = ({ label }: PillOption) => /\d$/.test(label)
  options.forEach((option, i) => {
    if (!values.includes(option.value)) return
    const before = options[i - 1]
    if (
      before &&
      values.includes(before.value) &&
      isNumbered(before) &&
      isNumbered(option)
    )
      runs[runs.length - 1].push(option.label)
    else runs.push([option.label])
  })
  return runs
    .flatMap((run) =>
      run.length > 2 ? [`${run[0]}–${run[run.length - 1]}`] : run
    )
    .join(', ')
}

const OptionIcon = ({ src, dim }: { src: string; dim?: boolean }) => (
  <Box
    component="img"
    src={src}
    alt=""
    sx={{
      width: 18,
      height: 18,
      objectFit: 'contain',
      flexShrink: 0,
      ...(dim && { filter: 'grayscale(1)', opacity: 0.45 }),
    }}
  />
)

/**
 * A member's option: a compact pill (its icon, the value, a caret) that opens a menu of the
 * choices; gold when it is the team's own. With `onToggle`, several of them can be ticked.
 */
export function OptionPill({
  options,
  own,
  disabled,
  label,
  icon,
  heading,
  small,
  ...choice
}: {
  options: readonly PillOption[]
  own: boolean
  disabled?: boolean
  label: string
  /** before the value: the option's own icon, else this */
  icon?: ReactNode
  /** a line over the choices (the signature weapon's name) */
  heading?: ReactNode
  /** in a row of other controls */
  small?: boolean
} & (
  | { value: string; onChange: (value: string) => void }
  | { values: readonly string[]; onToggle: (value: string) => void }
)) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const several = 'values' in choice
  const values = several ? choice.values : [choice.value]
  const chosen = options.filter((o) => values.includes(o.value))
  const first = chosen[0] ?? options[0]
  const text = several ? chosenText(options, values) : first.label
  const gold = own || !!anchor
  return (
    <>
      <ButtonBase
        disabled={disabled}
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-label={`${label}: ${text}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        title={label}
        sx={{
          ...focusSx,
          ...quickSx,
          ...numSx,
          display: 'inline-flex',
          alignItems: 'center',
          gap: small ? 0.375 : 0.5,
          height: { xs: 32, sm: small ? 26 : 28 },
          pl: 0.75,
          pr: 0.375,
          borderRadius: tokens.radius.pill,
          border: hairline,
          borderColor: gold ? alpha(giTokens.gold, 0.5) : tokens.hairlineStrong,
          bgcolor: gold ? alpha(giTokens.gold, 0.12) : tokens.inset,
          color: gold ? giTokens.goldLight : 'text.secondary',
          fontSize: small ? 12 : 12.5,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          '&:hover': {
            borderColor: gold ? giTokens.gold : alpha(giTokens.gold, 0.45),
          },
          '&.Mui-disabled': { opacity: 0.5 },
        }}
      >
        {first.icon ? (
          <OptionIcon src={first.icon} dim={chosen.every((o) => o.dim)} />
        ) : (
          icon
        )}
        {text}
        <KeyboardArrowDownRoundedIcon
          sx={{ fontSize: small ? 14 : 16, opacity: 0.7 }}
        />
      </ButtonBase>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
        slotProps={{ paper: { sx: { minWidth: 150, maxWidth: 260 } } }}
      >
        {heading && (
          <Typography
            sx={{ ...type.label, fontWeight: 700, px: 2, pt: 0.5, pb: 1 }}
          >
            {heading}
          </Typography>
        )}
        {options.map((o) => {
          const isOn = values.includes(o.value)
          return (
            <MenuItem
              key={o.value}
              dense
              selected={isOn}
              role={several ? 'menuitemcheckbox' : undefined}
              aria-checked={several ? isOn : undefined}
              // (one stays ticked)
              disabled={several && isOn && values.length === 1}
              onClick={() => {
                if (several) return choice.onToggle(o.value)
                setAnchor(null)
                choice.onChange(o.value)
              }}
              sx={{
                gap: 1,
                fontSize: 13.5,
                fontWeight: 600,
                ...numSx,
                ...(several && {
                  pl: 1,
                  '&.Mui-disabled': { opacity: 1 },
                }),
              }}
            >
              {several && (
                <Checkbox
                  size="small"
                  checked={isOn}
                  disabled={isOn && values.length === 1}
                  tabIndex={-1}
                  disableRipple
                  sx={{ p: 0.25 }}
                />
              )}
              {o.icon && <OptionIcon src={o.icon} dim={o.dim} />}
              {o.label}
              {o.note && (
                <Box
                  component="span"
                  sx={{ ...type.label, fontSize: 11.5, ml: 'auto', pl: 1 }}
                >
                  {o.note}
                </Box>
              )}
            </MenuItem>
          )
        })}
      </Menu>
    </>
  )
}
