import {
  afterPaint,
  DropdownButton,
  SqBadge,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckBoxOutlineBlankRoundedIcon from '@mui/icons-material/CheckBoxOutlineBlankRounded'
import CheckBoxRoundedIcon from '@mui/icons-material/CheckBoxRounded'
import type { Palette, Theme } from '@mui/material'
import { alpha, Box, ButtonBase, Divider, MenuItem } from '@mui/material'
import type { ReactNode } from 'react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { SheetSwitches } from '../../context'
import type { BuffOption } from './BuffStateText'
import { buffStateName, withStates } from './BuffStateText'

/** Green while it is on, so that a column of them reads at a glance */
const fieldSx = (on: boolean) => (theme: Theme) => {
  const { success, text } = theme.palette
  return {
    width: '100%',
    minWidth: 0,
    minHeight: 36,
    justifyContent: 'flex-start',
    textAlign: 'left',
    px: 1.25,
    py: 0.75,
    borderRadius: 1,
    fontSize: 13,
    fontWeight: 600,
    lineHeight: '18px',
    color: on ? text.primary : text.secondary,
    bgcolor: on ? alpha(success.main, 0.12) : alpha(giTokens.parchment, 0.03),
    boxShadow: `inset 0 0 0 1px ${on ? alpha(success.main, 0.45) : giTokens.hairlineStrong}`,
    transition: 'background-color .12s, box-shadow .12s, color .12s',
    '&:hover': {
      color: text.primary,
      bgcolor: on ? alpha(success.main, 0.18) : alpha(giTokens.parchment, 0.07),
      boxShadow: `inset 0 0 0 1px ${alpha(on ? success.main : giTokens.parchment, on ? 0.6 : 0.26)}`,
    },
    '&.Mui-focusVisible': {
      outline: `2px solid ${giTokens.gold}`,
      outlineOffset: 2,
    },
  } as const
}

/** A condition of a sheet to set: a checkbox, or a menu when it has several states */
export function ConditionalSwitch({
  name,
  options,
  state: { value: saved, note },
  onChange,
}: {
  name: ReactNode
  options: readonly BuffOption[]
  state: ReturnType<SheetSwitches['stateOf']>
  onChange: (value: string) => void
}) {
  // (a click shows at once, the figures it changes right after)
  const [value, select] = useOptimisticValue(saved, false)
  const set = (next: string) => {
    select(next)
    afterPaint(() => onChange(next))
  }
  return (
    <Box className="sheet-state" sx={{ minWidth: 0 }}>
      {options.length > 1 ? (
        <StateSelect
          name={name}
          options={options}
          value={value}
          onChange={set}
        />
      ) : (
        <StateCheckbox
          name={
            <>
              {name}
              <StateBadge name={options[0].name} />
            </>
          }
          on={!!value}
          onChange={(on) => set(on ? options[0].value : '')}
        />
      )}
      {note && value === saved && (
        <Box
          sx={{
            px: 0.5,
            pt: 0.5,
            fontSize: 12,
            lineHeight: '16px',
            color: 'text.secondary',
          }}
        >
          {note}
        </Box>
      )}
    </Box>
  )
}

function StateCheckbox({
  name,
  on,
  onChange,
}: {
  name: ReactNode
  on: boolean
  onChange: (on: boolean) => void
}) {
  const Icon = on ? CheckBoxRoundedIcon : CheckBoxOutlineBlankRoundedIcon
  return (
    <ButtonBase
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
      sx={[fieldSx(on), { gap: 1 }]}
    >
      <Icon
        sx={{
          flexShrink: 0,
          fontSize: 18,
          color: on ? 'success.main' : 'text.secondary',
        }}
      />
      <Box component="span" sx={{ minWidth: 0 }}>
        {name}
      </Box>
    </ButtonBase>
  )
}

function StateSelect({
  name,
  options,
  value,
  onChange,
}: {
  name: ReactNode
  options: readonly BuffOption[]
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation('page_team')
  const id = useId()
  const off = t('buffState.off', 'Off')
  return (
    <>
      <Box
        id={id}
        sx={{
          px: 0.25,
          pb: 0.5,
          fontSize: 12.5,
          fontWeight: 600,
          lineHeight: '16px',
          color: 'text.secondary',
        }}
      >
        {name}
      </Box>
      <DropdownButton
        fullWidth
        aria-labelledby={`${id} ${id}-value`}
        sx={[
          fieldSx(!!value),
          { '& .MuiButton-endIcon': { ml: 'auto', color: 'text.secondary' } },
        ]}
        title={
          <Box
            component="span"
            id={`${id}-value`}
            sx={{ flex: 1, minWidth: 0, whiteSpace: 'normal' }}
          >
            {value ? buffStateName(options, value) : off}
          </Box>
        }
      >
        <MenuItem selected={!value} onClick={() => onChange('')}>
          {off}
        </MenuItem>
        <Divider />
        {withStates(options, value).map((option) => (
          <MenuItem
            key={option.value}
            selected={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.name}
          </MenuItem>
        ))}
      </DropdownButton>
    </>
  )
}

/** The one state's name, in its element's colour */
export function StateBadge({ name }: { name: ReactNode }) {
  if (!name) return null
  const { color, children } =
    typeof name === 'object' && 'props' in name
      ? (name.props as { color?: keyof Palette; children?: ReactNode })
      : {}
  return (
    <SqBadge sx={{ ml: 0.75, whiteSpace: 'unset' }} color={color ?? 'primary'}>
      {color ? <span>{children}</span> : name}
    </SqBadge>
  )
}
