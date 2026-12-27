import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { MemberPageState } from '@genshin-optimizer/engine/team'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { BuffOption } from '@genshin-optimizer/gi/ui'
import {
  BuffOnDot,
  buffStateName,
  buffStateTip,
  withStates,
} from '@genshin-optimizer/gi/ui'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import type { ButtonBaseProps } from '@mui/material'
import {
  alpha,
  Box,
  ButtonBase,
  Divider,
  Menu,
  MenuItem,
  Switch,
} from '@mui/material'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { focusSx } from '../TeamOptimize/ui'

/** A buff's state to set: a switch, or a menu when it has several */
export function BuffStateControl({
  labelledBy,
  options,
  state,
  onChange,
  disabled = false,
}: {
  /** The id of what shows its name */
  labelledBy: string
  options: readonly BuffOption[]
  state: MemberPageState
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { value, automatic, byHand } = state
  const several = options.length > 1
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null)
  return (
    <SuspenseTooltip
      arrow
      // (not over the open menu, nor over the rows around it as the pointer passes)
      title={
        automatic.from && !byHand && !menuAt
          ? buffStateTip(t, state, several)
          : ''
      }
      enterDelay={400}
      enterNextDelay={400}
    >
      <Box
        component="span"
        sx={{
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          maxWidth: '100%',
          ...(several && { flex: '1 1 auto' }),
        }}
      >
        {several ? (
          <StateMenu
            labelledBy={labelledBy}
            options={options}
            state={state}
            onChange={onChange}
            anchor={menuAt}
            setAnchor={setMenuAt}
            disabled={disabled}
          />
        ) : (
          <Switch
            size="small"
            checked={!!value}
            disabled={disabled}
            onChange={(_, on) => onChange(on ? options[0].value : '')}
            inputProps={{ 'aria-labelledby': labelledBy }}
            sx={{ mr: -0.5 }}
          />
        )}
      </Box>
    </SuspenseTooltip>
  )
}

/** Whether it has an automatic state to go back to */
export const canReset = ({ automatic, onPage }: MemberPageState) =>
  !!automatic.from || !!onPage

/** Has a buff set by hand follow what is automatic again */
export function ResetState(
  props: Pick<ButtonBaseProps, 'onClick' | 'disabled'>
) {
  const { t } = useTranslation('page_team')
  return (
    <ButtonBase
      {...props}
      sx={{
        flexShrink: 0,
        borderRadius: 0.5,
        font: 'inherit',
        fontWeight: 600,
        color: 'primary.main',
        '&:hover': { textDecoration: 'underline' },
        ...focusSx,
      }}
    >
      {t('buffState.reset', 'Reset')}
    </ButtonBase>
  )
}

function StateMenu({
  labelledBy,
  options,
  state,
  onChange,
  anchor,
  setAnchor,
  disabled,
}: {
  labelledBy: string
  options: readonly BuffOption[]
  state: MemberPageState
  onChange: (value: string) => void
  /** What the open menu hangs from */
  anchor: HTMLElement | null
  setAnchor: (anchor: HTMLElement | null) => void
  disabled: boolean
}) {
  const { t } = useTranslation('page_team')
  const { value, automatic, byHand } = state
  const resets = canReset(state)
  // (what it is automatically has an entry of its own where it can go back to it)
  const states = withStates(
    options,
    resets && !byHand ? '' : value,
    resets ? '' : automatic.value
  )
  const id = useId()
  const off = t('buffState.off', 'Off')
  const stateName = (v: string) => (v ? buffStateName(options, v) : off)
  const pick = (next: string) => {
    setAnchor(null)
    onChange(next)
  }
  return (
    <>
      <ButtonBase
        id={id}
        disabled={disabled}
        // (its name, then its state)
        aria-labelledby={`${labelledBy} ${id}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={(theme) => ({
          flex: 1,
          gap: 0.75,
          minWidth: 0,
          height: 32,
          pl: 1.25,
          pr: 0.5,
          borderRadius: 1,
          fontSize: 13,
          fontWeight: 600,
          color: value ? 'text.primary' : 'text.secondary',
          bgcolor: alpha(giTokens.parchment, 0.04),
          boxShadow: `inset 0 0 0 1px ${
            byHand && resets
              ? alpha(theme.palette.primary.main, 0.55)
              : giTokens.hairlineStrong
          }`,
          transition: 'background-color .12s, box-shadow .12s',
          '&:hover': { bgcolor: alpha(giTokens.parchment, 0.09) },
          ...focusSx,
          '&.Mui-disabled': { opacity: 0.5 },
        })}
      >
        {!!value && <BuffOnDot />}
        <Box
          component="span"
          sx={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textAlign: 'left',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {stateName(value)}
        </Box>
        <KeyboardArrowDownRoundedIcon
          sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0 }}
        />
      </ButtonBase>
      <Menu
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ dense: true, 'aria-labelledby': id }}
        slotProps={{ paper: { sx: { mt: 0.5, maxHeight: '50vh' } } }}
      >
        {resets && (
          <MenuItem selected={!byHand} onClick={() => pick(automatic.value)}>
            {t('buffState.automatic', 'Automatic')}
            <Box component="span" sx={{ color: 'text.secondary', ml: 0.75 }}>
              {stateName(automatic.value)}
            </Box>
          </MenuItem>
        )}
        {resets && <Divider />}
        {[{ value: '', name: off }, ...states].map((o) => (
          <MenuItem
            key={o.value}
            selected={(byHand || !resets) && value === o.value}
            onClick={() => pick(o.value)}
          >
            {o.name}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
