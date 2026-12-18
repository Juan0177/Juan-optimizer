import type {
  InputMoment,
  PlayerSkill,
  RotationAction,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  FIRST_ROTATIONS,
  firstRotations,
  PLAYER_LATENESS,
  PLAYER_SKILLS,
  seconds as plainSeconds,
  STEADY_COUNTED,
  STEADY_RANGE,
  STEADY_REPEATS,
} from '@genshin-optimizer/engine/sim'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded'
import SportsEsportsRoundedIcon from '@mui/icons-material/SportsEsportsRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Divider,
  InputBase,
  Menu,
  MenuItem,
  Tooltip,
} from '@mui/material'
import i18next from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localizeDecimal } from './format'
import { focusSx, numSx, quickSx, tokens, type } from './ui'

export {
  DEFAULT_SWAP_FRAMES,
  FIRST_ROTATIONS,
  firstRotations,
  flatActions,
  frameOverrides,
  openerActions,
  openerCounted,
  pingToSwapFrames,
  type RotationTimingSettings,
  STEADY_COUNTED,
  STEADY_RANGE,
  STEADY_REPEATS,
  swapFramesToPing,
  type TimingEdit,
  timingPing,
  withPing,
  withSwapFrames,
} from '@genshin-optimizer/engine/sim'

/** Frames as seconds with 2 decimals, in the site's decimal separator ("1.25" / "1,25") */
export const seconds = (frames: number) =>
  localizeDecimal(
    plainSeconds(frames),
    i18next.isInitialized ? i18next.language : undefined
  )

/**
 * The rotations-counted setting's tooltip: what Steady DPS and First 1–6 play and count (a Burst
 * every 3rd rotation or rarer: a whole cycle of it counted after the same warm-up)
 */
export function RotationsCountedTip({ steadyLabel }: { steadyLabel: string }) {
  const { t } = useTranslation('page_team')
  const warmUp = STEADY_REPEATS - STEADY_COUNTED
  const third = { from3: warmUp + 1, to3: warmUp + 3 }
  return (
    <Box component="span" sx={{ display: 'grid', gap: 1 }}>
      <span>
        <Box component="strong" sx={{ display: 'block' }}>
          {steadyLabel}
        </Box>
        {t('teamOpt.timing.steadyTip', {
          defaultValue:
            'The default. Played {{to}} times in a row, rotations {{from}}–{{to}} averaged: the pace once cooldowns carry over.',
          ...STEADY_RANGE,
        })}{' '}
        {t('teamOpt.timing.steadyCycleTip', {
          defaultValue:
            'A first rotation written apart plays before them as a setup. A Burst used only every 3rd rotation or less often is counted over a whole cycle: {{to3}} played, rotations {{from3}}–{{to3}} averaged. Min ER checks the Bursts in the rotations averaged.',
          ...third,
        })}
      </span>
      <span>
        <Box component="strong" sx={{ display: 'block' }}>
          {t('teamOpt.timing.firstTipTitle', 'First 1–6 rotations')}
        </Box>
        {t(
          'teamOpt.timing.firstTip',
          'Counted from the start, every cooldown ready, like a timed challenge.'
        )}
      </span>
    </Box>
  )
}

/**
 * Dropdown for choosing which rotations are counted: Steady DPS (the repeating pace) or the
 * first 1–6 rotations from the start (with an "Opener counted" toggle when an opener is written).
 * Shared by the rotation line (`pill`) and the Write rotation modal (`outlined`).
 */
export function RotationsDropdown({
  timing,
  hasOpener,
  onChange,
  disabled,
  variant = 'pill',
}: {
  timing: RotationTimingSettings
  hasOpener: boolean
  onChange: (next: RotationTimingSettings) => void
  disabled?: boolean
  variant?: 'pill' | 'outlined'
}) {
  const { t } = useTranslation('page_team')
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const first = firstRotations(timing)
  const steadyLabel = t('teamOpt.timing.steady', {
    defaultValue: 'Steady DPS (rot {{from}}–{{to}})',
    ...STEADY_RANGE,
  })
  const firstLabel = (n: number) =>
    n === 1
      ? t('teamOpt.timing.firstOne', 'First rotation')
      : t('teamOpt.timing.firstN', {
          defaultValue: 'First {{count}} rotations',
          count: n,
        })
  const currentLabel = first === undefined ? steadyLabel : firstLabel(first)
  const tip = <RotationsCountedTip steadyLabel={steadyLabel} />
  const choose = (rotations: number | undefined) => {
    setMenu(null)
    if (rotations === first) return
    const { rotations: _previous, ...rest } = timing
    onChange(rotations === undefined ? rest : { ...rest, rotations })
  }
  const toggleOpenerCounted = () => {
    const { countOpener: _count, ...rest } = timing
    onChange(timing.countOpener ? rest : { ...rest, countOpener: true })
  }
  const check = (on: boolean) => (
    <CheckRoundedIcon
      sx={{ fontSize: 16, mr: 1, opacity: on ? 1 : 0, color: tokens.gold }}
    />
  )
  const ariaLabel = `${t('teamOpt.timing.counted', 'Counted')}: ${currentLabel}`

  return (
    <>
      <Tooltip arrow title={menu ? '' : tip} placement="top">
        <span>
          {variant === 'outlined' ? (
            <Button
              size="small"
              color="inherit"
              variant="outlined"
              disabled={disabled}
              onClick={(e) => setMenu(e.currentTarget)}
              startIcon={<RepeatRoundedIcon fontSize="small" />}
              endIcon={<ExpandMoreRoundedIcon fontSize="small" />}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              aria-label={ariaLabel}
              sx={(theme) => ({
                borderColor:
                  first !== undefined
                    ? alpha(theme.palette.primary.main, 0.6)
                    : 'divider',
                color: first !== undefined ? 'primary.main' : 'text.primary',
                bgcolor:
                  first !== undefined
                    ? alpha(theme.palette.primary.main, 0.1)
                    : 'transparent',
                whiteSpace: 'nowrap',
                ...numSx,
                '& .MuiButton-endIcon': { ml: 0.25 },
              })}
            >
              {currentLabel}
            </Button>
          ) : (
            <ButtonBase
              onClick={(e) => setMenu(e.currentTarget)}
              disabled={disabled}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              aria-label={ariaLabel}
              sx={{
                ...quickSx,
                ...focusSx,
                height: 28,
                pl: 0.875,
                pr: 0.5,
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
              <RepeatRoundedIcon
                sx={{ fontSize: 15, color: 'text.secondary' }}
              />
              {currentLabel}
              <ExpandMoreRoundedIcon
                sx={{ fontSize: 16, color: 'text.secondary' }}
              />
            </ButtonBase>
          )}
        </span>
      </Tooltip>
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 200, mt: 0.5 } } }}
      >
        <MenuItem
          selected={first === undefined}
          onClick={() => choose(undefined)}
          sx={{ fontSize: 13.5, ...numSx }}
        >
          {check(first === undefined)}
          {steadyLabel}
          <Box component="span" sx={{ ...type.label, ml: 1 }}>
            {t('teamOpt.timing.default', 'default')}
          </Box>
        </MenuItem>
        <Divider sx={{ my: '4px !important' }} />
        {FIRST_ROTATIONS.map((n) => (
          <MenuItem
            key={n}
            selected={first === n}
            onClick={() => choose(n)}
            sx={{ fontSize: 13.5, ...numSx }}
          >
            {check(first === n)}
            {firstLabel(n)}
          </MenuItem>
        ))}
        {first !== undefined &&
          hasOpener && [
            <Divider key="divider" />,
            <Tooltip
              key="opener"
              arrow
              describeChild
              placement="left"
              title={t(
                'teamOpt.timing.openerCountedTip',
                'Your “First rotation only” (in the rotation writer). Off (default): played before the start as a setup and not counted; its cooldowns, summons and auras carry into the rotations. On: it is the first rotation, and counted.'
              )}
            >
              <MenuItem onClick={toggleOpenerCounted} sx={{ fontSize: 13.5 }}>
                <Checkbox
                  size="small"
                  checked={!!timing.countOpener}
                  sx={{ p: 0, mr: 1 }}
                  tabIndex={-1}
                />
                {t('teamOpt.timing.openerCounted', 'Opener counted')}
              </MenuItem>
            </Tooltip>,
          ]}
      </Menu>
    </>
  )
}

/** A dotted underline: this label has an explanation on hover */
export const hintSx = {
  cursor: 'help',
  textDecoration: 'underline dotted',
  textUnderlineOffset: 3,
} as const

export function actionName(
  t: ReturnType<typeof useTranslation>['t'],
  a: RotationAction
): string {
  switch (a.kind) {
    case 'skill':
      return a.stacks
        ? t('teamOpt.timing.kind.skillHoldStacks', {
            defaultValue: 'Skill (hold, {{count}} stacks)',
            defaultValue_one: 'Skill (hold, {{count}} stack)',
            count: a.stacks,
          })
        : a.hold
          ? t('teamOpt.timing.kind.skillHold', 'Skill (hold)')
          : t('teamOpt.timing.kind.skill', 'Skill')
    case 'burst':
      return t('teamOpt.timing.kind.burst', 'Burst')
    case 'normal':
      return t('teamOpt.timing.kind.normal', {
        defaultValue: 'Normal attack ×{{count}}',
        count: a.count ?? 1,
      })
    case 'charged':
      return a.beams
        ? t('teamOpt.timing.kind.chargedBeams', {
            defaultValue: 'Charged attack, {{count}} beams',
            count: a.beams,
          })
        : a.spins
          ? a.final
            ? t('teamOpt.timing.kind.chargedSpinsFinal', {
                defaultValue:
                  'Charged attack, {{count}} spins and the finisher',
                count: a.spins,
              })
            : t('teamOpt.timing.kind.chargedSpins', {
                defaultValue: 'Charged attack, {{count}} spins',
                count: a.spins,
              })
          : t('teamOpt.timing.kind.charged', 'Charged attack')
    case 'plunge':
      return t('teamOpt.timing.kind.plunge', 'Plunge')
    case 'dash':
      return t('teamOpt.timing.kind.dash', 'Dash')
    case 'jump':
      return t('teamOpt.timing.kind.jump', 'Jump')
    case 'wait':
      if (a.walk) return t('teamOpt.frames.walkCancel', 'Walk')
      if (a.shard) return t('teamOpt.frames.pickup', 'Pick up shard')
      return a.outOfRange
        ? t('teamOpt.timing.kind.outOfRange', 'Out of range')
        : t('teamOpt.timing.kind.wait', 'Wait')
    case 'swap':
      return t('teamOpt.timing.kind.swap', 'Swap in')
  }
}

/**
 * A frame count: typed directly, committed on blur or Enter (each change replays the rotation).
 * Edited values are gold, with the default in their tooltip.
 */
export function FramesInput({
  value,
  defaultValue,
  min,
  max = Number.MAX_SAFE_INTEGER,
  onChange,
  label,
  large,
  unit = 'f',
  tip,
}: {
  value: number
  defaultValue: number
  min: number
  max?: number
  onChange: (v: number) => void
  label: string
  large?: boolean
  /** The suffix: f (frames) or ms */
  unit?: string
  /** Replaces the tooltip (frames in seconds, or the default when edited) */
  tip?: string
}) {
  const { t } = useTranslation('page_team')
  const [draft, setDraft] = useState<string | undefined>(undefined)
  const edited = value !== defaultValue
  const commit = () => {
    if (draft === undefined) return
    const n = Math.round(Number(draft))
    setDraft(undefined)
    if (draft.trim() !== '' && Number.isFinite(n))
      onChange(Math.min(max, Math.max(min, n)))
  }
  const input = (
    <InputBase
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape' && draft !== undefined) {
          e.stopPropagation()
          setDraft(undefined)
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          setDraft(undefined)
          onChange(
            Math.min(max, Math.max(min, value + (e.key === 'ArrowUp' ? 1 : -1)))
          )
        }
      }}
      inputProps={{
        inputMode: 'numeric',
        'aria-label': label,
        style: { textAlign: 'right' },
      }}
      endAdornment={
        <Box
          component="span"
          sx={{ fontSize: 12, color: 'text.secondary', ml: 0.5 }}
        >
          {unit}
        </Box>
      }
      sx={(theme) => ({
        width: large ? '100%' : 84,
        maxWidth: large ? 104 : undefined,
        px: 1,
        py: 0,
        borderRadius: 1,
        fontSize: large ? 18 : 14,
        fontWeight: large ? 700 : edited ? 700 : 500,
        fontVariantNumeric: 'tabular-nums',
        color: edited ? 'primary.main' : 'text.primary',
        border: `1px solid ${
          edited
            ? alpha(theme.palette.primary.main, 0.6)
            : alpha(theme.palette.text.primary, 0.14)
        }`,
        bgcolor: edited
          ? alpha(theme.palette.primary.main, 0.08)
          : 'transparent',
        '&.Mui-focused': {
          borderColor: 'primary.main',
          boxShadow: `0 0 0 2px ${alpha(theme.palette.primary.main, 0.25)}`,
        },
        '& input': { py: large ? 0.25 : 0.5 },
      })}
    />
  )
  if (tip || unit !== 'f')
    return tip ? (
      <Tooltip arrow placement="left" title={tip}>
        {input}
      </Tooltip>
    ) : (
      input
    )
  return edited ? (
    <Tooltip
      arrow
      placement="left"
      title={t('teamOpt.timing.defaultFrames', {
        defaultValue: 'Default · {{frames}} frames ({{seconds}} s)',
        frames: defaultValue,
        seconds: seconds(defaultValue),
      })}
    >
      {input}
    </Tooltip>
  ) : (
    <Tooltip
      arrow
      placement="left"
      title={t('teamOpt.timing.inSeconds', {
        defaultValue: '{{seconds}} s',
        seconds: seconds(value),
      })}
    >
      {input}
    </Tooltip>
  )
}

const SKILL_MOMENT_ROWS: { moment: InputMoment | 'hold'; label: string }[] = [
  { moment: 'repeat', label: 'Same button again' },
  { moment: 'switch', label: 'Another button (E → Q)' },
  { moment: 'weave', label: 'Weaving (N E N E)' },
  { moment: 'swap', label: 'Swap' },
  { moment: 'afterSwap', label: 'First input after a swap' },
  { moment: 'afterBurst', label: 'After a Burst' },
  { moment: 'cue', label: 'On a cooldown or gauge' },
  { moment: 'hold', label: 'Held Skill, longer' },
]

/** A player skill's name */
export function playerSkillLabel(
  t: ReturnType<typeof useTranslation>['t'],
  skill: PlayerSkill
) {
  return skill === 'pro'
    ? t('teamOpt.timing.skillPro', 'Pro')
    : skill === 'normal'
      ? t('teamOpt.timing.skillNormal', 'Normal')
      : t('teamOpt.timing.skillCasual', 'Casual')
}

/**
 * How the rotation is played: Pro (every input on its earliest frame, the default) or later as
 * people play (Normal, Casual). A pill on the rotation's line, an outlined button in the writer.
 */
export function PlayerSkillDropdown({
  timing,
  onChange,
  disabled,
  variant = 'pill',
}: {
  timing: RotationTimingSettings
  onChange: (next: RotationTimingSettings) => void
  disabled?: boolean
  variant?: 'pill' | 'outlined'
}) {
  const { t } = useTranslation('page_team')
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const skill = timing.playerSkill ?? 'pro'
  const edited = skill !== 'pro'
  const label = playerSkillLabel(t, skill)
  const title = t('teamOpt.timing.skill', 'Player skill')
  const choose = (next: PlayerSkill) => {
    setMenu(null)
    if (next === skill) return
    const { playerSkill: _previous, ...rest } = timing
    onChange(next === 'pro' ? rest : { ...rest, playerSkill: next })
  }
  const describe = (s: PlayerSkill) =>
    s === 'pro'
      ? t(
          'teamOpt.timing.skillProTip',
          'Every input on its earliest frame, as theorycrafting counts it'
        )
      : s === 'normal'
        ? t(
            'teamOpt.timing.skillNormalTip',
            'A few frames late, mostly when weaving two buttons (N E N E): a tight rotation about 6% longer'
          )
        : t(
            'teamOpt.timing.skillCasualTip',
            'Relaxed timing, far slower when weaving two buttons: a weaving rotation about 11% longer, a simple one about 3%'
          )
  const tip = `${title}: ${label}. ${describe(skill)}.`
  const icon = (
    <SportsEsportsRoundedIcon
      sx={{ fontSize: 15, color: edited ? tokens.gold : 'text.secondary' }}
    />
  )
  return (
    <>
      <Tooltip arrow title={menu ? '' : tip} placement="top">
        <span>
          {variant === 'outlined' ? (
            <Button
              size="small"
              color="inherit"
              variant="outlined"
              disabled={disabled}
              onClick={(e) => setMenu(e.currentTarget)}
              startIcon={<SportsEsportsRoundedIcon fontSize="small" />}
              endIcon={<ExpandMoreRoundedIcon fontSize="small" />}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              aria-label={`${title}: ${label}`}
              sx={(theme) => ({
                borderColor: edited
                  ? alpha(theme.palette.primary.main, 0.6)
                  : 'divider',
                color: edited ? 'primary.main' : 'text.primary',
                bgcolor: edited
                  ? alpha(theme.palette.primary.main, 0.1)
                  : 'transparent',
                whiteSpace: 'nowrap',
                '& .MuiButton-endIcon': { ml: 0.25 },
              })}
            >
              {label}
            </Button>
          ) : (
            <ButtonBase
              onClick={(e) => setMenu(e.currentTarget)}
              disabled={disabled}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              aria-label={`${title}: ${label}`}
              sx={{
                ...quickSx,
                ...focusSx,
                height: 28,
                pl: 0.875,
                pr: 0.5,
                gap: 0.5,
                borderRadius: 999,
                border: '1px solid transparent',
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                color: edited ? tokens.gold : 'text.primary',
                '&:hover': {
                  bgcolor: alpha(giTokens.parchment, 0.05),
                  borderColor: tokens.hairlineStrong,
                },
                '&.Mui-disabled': { opacity: 0.5 },
              }}
            >
              {icon}
              {label}
              <ExpandMoreRoundedIcon
                sx={{ fontSize: 16, color: 'text.secondary' }}
              />
            </ButtonBase>
          )}
        </span>
      </Tooltip>
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': title }}
        slotProps={{ paper: { sx: { width: 320, mt: 0.5 } } }}
      >
        <Box
          component="li"
          role="presentation"
          sx={{ ...type.label, px: 2, pt: 0.5, pb: 0.75 }}
        >
          {title}
        </Box>
        {PLAYER_SKILLS.map((s) => (
          <MenuItem
            key={s}
            role="menuitemradio"
            aria-checked={s === skill}
            selected={s === skill}
            onClick={() => choose(s)}
            sx={{ alignItems: 'flex-start', gap: 1, py: 0.875 }}
          >
            <CheckRoundedIcon
              sx={{
                fontSize: 16,
                mt: 0.25,
                opacity: s === skill ? 1 : 0,
                color: tokens.gold,
              }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ fontSize: 13.5, fontWeight: 600 }}>
                {playerSkillLabel(t, s)}
                {s === 'pro' && (
                  <Box component="span" sx={{ ...type.label, ml: 1 }}>
                    {t('teamOpt.timing.default', 'default')}
                  </Box>
                )}
              </Box>
              <Box
                sx={{
                  ...type.label,
                  whiteSpace: 'normal',
                  lineHeight: 1.35,
                  mt: 0.25,
                }}
              >
                {describe(s)}
              </Box>
            </Box>
          </MenuItem>
        ))}
        <Divider sx={{ my: '6px !important' }} />
        <Box
          component="li"
          role="presentation"
          sx={{
            px: 2,
            pb: 0.75,
            display: 'grid',
            gridTemplateColumns: '1fr auto auto',
            columnGap: 2,
            rowGap: 0.25,
            fontSize: 12,
            color: 'text.secondary',
            ...numSx,
          }}
        >
          <Box component="span">
            {t('teamOpt.timing.skillLateBy', 'Frames late')}
          </Box>
          {(['normal', 'casual'] as const).map((s) => (
            <Box
              key={s}
              component="span"
              sx={{
                textAlign: 'right',
                fontWeight: 600,
                color: s === skill ? 'text.primary' : undefined,
              }}
            >
              {playerSkillLabel(t, s)}
            </Box>
          ))}
          {SKILL_MOMENT_ROWS.map(({ moment, label: row }) => [
            <Box key={`${moment}-label`} component="span">
              {t(`teamOpt.timing.skillMoment.${moment}`, row)}
            </Box>,
            ...(['normal', 'casual'] as const).map((s) => (
              <Box
                key={`${moment}-${s}`}
                component="span"
                sx={{
                  textAlign: 'right',
                  color: s === skill ? 'text.primary' : undefined,
                }}
              >
                {moment === 'hold' ? '+' : ''}
                {PLAYER_LATENESS[s][moment]}
              </Box>
            )),
          ])}
        </Box>
      </Menu>
    </>
  )
}
