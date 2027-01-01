import { afterPaint, useOptimisticValue } from '@genshin-optimizer/common/ui'
import type {
  PlayerSkill,
  RotationAction,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  DEFAULT_SWAP_FRAMES,
  FIRST_ROTATIONS,
  firstRotations,
  latenessRanges,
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
  Divider,
  InputBase,
  Menu,
  MenuItem,
  type MenuItemProps,
  type PopoverActions,
  Tooltip,
} from '@mui/material'
import i18next from 'i18next'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { localizeDecimal } from './format'
import {
  type PlayAtSkill,
  type SkillPlay,
  withPlayerSkill,
} from './playerSkillPlay'
import {
  leftOutTitle,
  playerSkillHow,
  playerSkillLabel,
  playerSkillNote,
} from './playerSkillText'
import {
  controlSx,
  focusSx,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from './ui'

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

/** Shows a choice at once, and makes it once that is on screen: the rotation is played again for it */
function useChoice<T>(value: T, make: (value: T) => void) {
  const [shown, show] = useOptimisticValue(value, false)
  const choose = (next: T) => {
    if (next === shown) return
    show(next)
    afterPaint(() => make(next))
  }
  return [shown, choose] as const
}

/** Where a timing setting is: a pill on the rotation's line, a button in the writer, a column's field */
type TimingVariant = 'pill' | 'outlined' | 'field'

/** A timing setting's button, which opens its menu */
export function TimingButton({
  variant,
  opens = 'menu',
  Icon,
  label,
  aside,
  name,
  edited,
  accent,
  open,
  disabled,
  onClick,
}: {
  variant: TimingVariant
  opens?: 'menu' | 'dialog'
  Icon: typeof RepeatRoundedIcon
  label: string
  /** What else is set, said after it (under it in a field) */
  aside?: string
  /** What the setting is called */
  name: string
  /** Set otherwise than by default */
  edited: boolean
  /** A pill set otherwise than by default is gold */
  accent?: boolean
  open: boolean
  disabled?: boolean
  onClick: (anchor: HTMLElement) => void
}) {
  const button = {
    disabled,
    onClick: (e: { currentTarget: HTMLElement }) => onClick(e.currentTarget),
    'aria-haspopup': opens,
    'aria-expanded': open,
    'aria-label': `${name}: ${[label, aside].filter(Boolean).join(', ')}`,
  }
  const more = aside && (
    <Box
      component="span"
      sx={{
        color: 'text.secondary',
        fontWeight: 500,
        fontSize: 12.5,
        ...(variant === 'field' && {
          '&::first-letter': { textTransform: 'uppercase' },
        }),
      }}
    >
      {variant === 'field' ? aside : `· ${aside}`}
    </Box>
  )
  if (variant === 'outlined')
    return (
      <Button
        {...button}
        size="small"
        color="inherit"
        variant="outlined"
        startIcon={<Icon fontSize="small" />}
        endIcon={<ExpandMoreRoundedIcon fontSize="small" />}
        sx={(theme) => ({
          borderColor: edited
            ? alpha(theme.palette.primary.main, 0.6)
            : 'divider',
          color: edited ? 'primary.main' : 'text.primary',
          bgcolor: edited
            ? alpha(theme.palette.primary.main, 0.1)
            : 'transparent',
          whiteSpace: 'nowrap',
          ...numSx,
          '& .MuiButton-endIcon': { ml: 0.25 },
        })}
      >
        {label}
        {more && <>&nbsp;{more}</>}
      </Button>
    )
  const gold = !!accent && edited
  const icon = (
    <Icon sx={{ fontSize: 15, color: gold ? tokens.gold : 'text.secondary' }} />
  )
  const chevron = (
    <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
  )
  if (variant === 'field')
    return (
      <ButtonBase
        {...button}
        sx={(theme) => ({
          ...controlSx(theme),
          ...quickSx,
          ...focusSx,
          ...numSx,
          width: '100%',
          height: 'auto',
          minHeight: 32,
          px: 1,
          py: 0.625,
          gap: 0.75,
          textAlign: 'left',
          fontSize: 13,
          fontWeight: 600,
          '&:hover': { bgcolor: alpha(giTokens.parchment, 0.07) },
          '&.Mui-disabled': { opacity: 0.5 },
        })}
      >
        {icon}
        <Box
          component="span"
          sx={{ flexGrow: 1, minWidth: 0, display: 'grid', lineHeight: 1.35 }}
        >
          {label}
          {more}
        </Box>
        {chevron}
      </ButtonBase>
    )
  return (
    <ButtonBase
      {...button}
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
        color: gold ? tokens.gold : 'text.primary',
        '&:hover': {
          bgcolor: alpha(giTokens.parchment, 0.05),
          borderColor: tokens.hairlineStrong,
        },
        '&.Mui-disabled': { opacity: 0.5 },
      }}
    >
      {icon}
      {label}
      {more}
      {chevron}
    </ButtonBase>
  )
}

/** Over a menu's choices: what they are of, or a word on them */
function MenuHead({ children }: { children: ReactNode }) {
  return (
    <Box
      component="li"
      role="presentation"
      sx={{ ...type.label, px: 2, pt: 0.5, pb: 0.75, whiteSpace: 'normal' }}
    >
      {children}
    </Box>
  )
}

/**
 * One of a menu's choices, with what it means under its name. `selected`: the one the menu opens on;
 * `checked`: the one chosen in a second group of them.
 */
function MenuChoice({
  selected,
  checked = selected,
  name,
  note,
  aside,
  caution,
  isDefault,
  ...item
}: Omit<MenuItemProps, 'children' | 'name'> & {
  checked?: boolean
  name: string
  note?: string
  /** A figure of it, at the end of its line */
  aside?: string
  /** What to know before choosing it, beside the figure */
  caution?: string
  isDefault?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <MenuItem
      {...item}
      role="menuitemradio"
      aria-checked={!!checked}
      selected={checked}
      sx={{
        alignItems: note ? 'flex-start' : 'center',
        gap: 1,
        py: note ? 0.875 : undefined,
      }}
    >
      <CheckRoundedIcon
        sx={{
          fontSize: 16,
          mt: note ? 0.25 : 0,
          opacity: checked ? 1 : 0,
          color: tokens.gold,
        }}
      />
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Box
          sx={{
            ...numSx,
            display: 'flex',
            alignItems: 'baseline',
            fontSize: 13.5,
            fontWeight: note ? 600 : 500,
          }}
        >
          {name}
          {isDefault && (
            <Box component="span" sx={{ ...type.label, ml: 1 }}>
              {t('teamOpt.timing.default', 'default')}
            </Box>
          )}
          <Box component="span" sx={{ ml: 'auto', pl: 1 }}>
            {caution && (
              <Box
                component="span"
                sx={{ ...type.label, color: 'warning.main', mr: 1 }}
              >
                {caution}
              </Box>
            )}
            {aside}
          </Box>
        </Box>
        {note && (
          <Box
            sx={{
              ...type.label,
              whiteSpace: 'normal',
              lineHeight: 1.35,
              mt: 0.25,
            }}
          >
            {note}
          </Box>
        )}
      </Box>
    </MenuItem>
  )
}

/** Whether the opener is counted with the rotations counted from the start, and what changes it */
export interface OpenerChoice {
  isCounted: boolean
  onCounted: (isCounted: boolean) => void
}

/** A timing with its opener counted, or not */
export function withOpenerCounted(
  timing: RotationTimingSettings,
  isCounted: boolean
): RotationTimingSettings {
  const { countOpener: _previous, ...rest } = timing
  return isCounted ? { ...rest, countOpener: true } : rest
}

/**
 * Dropdown for choosing which rotations are counted: Steady DPS (the repeating pace) or the first
 * 1–6 from the start, and whether a first rotation written apart (`opener`) is one of those: its
 * button says so too.
 */
export function RotationsDropdown({
  timing,
  opener,
  onChange,
  disabled,
  variant = 'pill',
}: {
  timing: RotationTimingSettings
  /** None: no first rotation is written apart */
  opener?: OpenerChoice
  onChange: (next: RotationTimingSettings) => void
  disabled?: boolean
  variant?: TimingVariant
}) {
  const { t } = useTranslation('page_team')
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [first, chooseFirst] = useChoice(
    firstRotations(timing),
    (rotations) => {
      const { rotations: _previous, ...rest } = timing
      onChange(rotations === undefined ? rest : { ...rest, rotations })
    }
  )
  const [isCounted, chooseCounted] = useChoice(!!opener?.isCounted, (counted) =>
    opener?.onCounted(counted)
  )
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
  const title = t('teamOpt.timing.rotationsCounted', 'Rotations counted')
  const pick = (choose: () => void) => () => {
    setMenu(null)
    choose()
  }
  const side = variant === 'field' ? 'left' : 'right'

  return (
    <>
      <Tooltip
        arrow
        title={menu ? '' : <RotationsCountedTip steadyLabel={steadyLabel} />}
        placement="top"
      >
        <span>
          <TimingButton
            variant={variant}
            Icon={RepeatRoundedIcon}
            label={first === undefined ? steadyLabel : firstLabel(first)}
            aside={
              first === undefined || !opener
                ? undefined
                : isCounted
                  ? t('teamOpt.timing.withOpener', 'opener counted')
                  : t('teamOpt.timing.withoutOpener', 'opener not counted')
            }
            name={title}
            edited={first !== undefined}
            open={!!menu}
            disabled={disabled}
            onClick={setMenu}
          />
        </span>
      </Tooltip>
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: side }}
        transformOrigin={{ vertical: 'top', horizontal: side }}
        MenuListProps={{ 'aria-label': title }}
        slotProps={{ paper: { sx: { width: 300, mt: 0.5 } } }}
      >
        <MenuHead>{title}</MenuHead>
        <MenuChoice
          selected={first === undefined}
          name={steadyLabel}
          isDefault
          onClick={pick(() => chooseFirst(undefined))}
        />
        {FIRST_ROTATIONS.map((n) => (
          <MenuChoice
            key={n}
            selected={first === n}
            name={firstLabel(n)}
            onClick={pick(() => chooseFirst(n))}
          />
        ))}
        {opener && [
          <Divider key="divider" sx={{ my: '6px !important' }} />,
          <MenuHead key="opener">
            {t('teamOpt.timing.opener', 'First rotation only (the opener)')}
          </MenuHead>,
          ...(first === undefined
            ? [
                <MenuHead key="steady">
                  {t(
                    'teamOpt.timing.openerSteady',
                    'Not counted: played once before them, to set them up.'
                  )}
                </MenuHead>,
              ]
            : [
                <MenuChoice
                  key="counted"
                  checked={isCounted}
                  name={t('teamOpt.timing.openerIn', 'Counted')}
                  note={
                    first === 1
                      ? t(
                          'teamOpt.timing.openerInAlone',
                          'It is the first rotation: only it counts'
                        )
                      : t('teamOpt.timing.openerInTip', {
                          defaultValue: 'It is the first of the {{count}}',
                          count: first,
                        })
                  }
                  onClick={pick(() => chooseCounted(true))}
                />,
                <MenuChoice
                  key="before"
                  checked={!isCounted}
                  name={t('teamOpt.timing.openerOut', 'Not counted')}
                  note={t(
                    'teamOpt.timing.openerOutTip',
                    'Played before the start as a setup: its cooldowns, summons and auras carry over'
                  )}
                  onClick={pick(() => chooseCounted(false))}
                />,
              ]),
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
  /** Undefined: several, not the same */
  value: number | undefined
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
  const edited = value !== undefined && value !== defaultValue
  const commit = () => {
    if (draft === undefined) return
    const n = Math.round(Number(draft))
    setDraft(undefined)
    if (draft.trim() !== '' && Number.isFinite(n))
      onChange(Math.min(max, Math.max(min, n)))
  }
  const input = (
    <InputBase
      value={draft ?? String(value ?? '')}
      placeholder="–"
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
          const from = value ?? defaultValue
          onChange(
            Math.min(max, Math.max(min, from + (e.key === 'ArrowUp' ? 1 : -1)))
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
      title={
        value === undefined
          ? ''
          : t('teamOpt.timing.inSeconds', {
              defaultValue: '{{seconds}} s',
              seconds: seconds(value),
            })
      }
    >
      {input}
    </Tooltip>
  )
}

const usePlayerSkill = (
  timing: RotationTimingSettings,
  onChange: (next: RotationTimingSettings) => void
) =>
  useChoice<PlayerSkill>(timing.playerSkill ?? 'pro', (skill) =>
    onChange(withPlayerSkill(timing, skill))
  )

/** The rotation played at each player skill while its menu is open, first at the one it has */
function useSkillPlays(
  isOpen: boolean,
  skill: PlayerSkill,
  playAt: PlayAtSkill | undefined
) {
  const [plays, setPlays] = useState<Partial<Record<PlayerSkill, SkillPlay>>>(
    {}
  )
  const latest = useRef({ skill, playAt })
  latest.current = { skill, playAt }
  useEffect(() => {
    const { skill: first, playAt } = latest.current
    if (!isOpen || !playAt) return
    let isClosed = false
    const playAll = async () => {
      for (const s of new Set([first, ...PLAYER_SKILLS])) {
        const play = await playAt(s, () => isClosed)
        if (isClosed) return
        if (play) setPlays((before) => ({ ...before, [s]: play }))
      }
    }
    playAll().catch(() => {})
    return () => {
      isClosed = true
      setPlays({})
    }
  }, [isOpen])
  return plays
}

const LATE_ROWS = [
  { press: 'kept', label: 'Attack (an early press is kept)' },
  { press: 'tapped', label: 'Skill, Burst, dash or swap' },
  { press: 'arriving', label: 'First button after a swap' },
  { press: 'timed', label: 'Cutting an attack short (N1 E)' },
  { press: 'weaved', label: 'Back and forth (N1 E N1 E)' },
  { press: 'letGo', label: 'Aimed shot or beam, held longer' },
  { press: 'held', label: 'Held Skill, held longer' },
] as const

/** How late Normal and Casual press each kind of button, and what they leave out for it */
function LatenessTable({
  skill,
  swapFrames,
  plays,
}: {
  skill: PlayerSkill
  swapFrames: number
  plays: Partial<Record<PlayerSkill, SkillPlay>>
}) {
  const { t } = useTranslation('page_team')
  const levels = (['normal', 'casual'] as const).map((level) => ({
    level,
    ranges: latenessRanges(level, swapFrames),
    color: level === skill ? 'text.primary' : undefined,
  }))
  return (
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
        whiteSpace: 'normal',
        ...numSx,
      }}
    >
      <Box component="span">
        {t('teamOpt.timing.skillLateBy', 'Frames late')}
      </Box>
      {levels.map(({ level, color }) => (
        <Box
          key={level}
          component="span"
          sx={{ textAlign: 'right', fontWeight: 600, color }}
        >
          {playerSkillLabel(t, level)}
        </Box>
      ))}
      {LATE_ROWS.map(({ press, label }) => [
        <Box key={`${press}-label`} component="span">
          {t(`teamOpt.timing.press.${press}`, label)}
        </Box>,
        ...levels.map(({ level, ranges, color }) => {
          const [least, most] = ranges[press]
          return (
            <Box
              key={`${press}-${level}`}
              component="span"
              sx={{ textAlign: 'right', color }}
            >
              {least === most ? least : `${least}–${most}`}
            </Box>
          )
        }),
      ])}
      <Box component="span" sx={{ gridColumn: '1 / -1', mt: 0.75 }}>
        {t(
          'teamOpt.timing.skillTooLate',
          'Pressed later, a stance or Burst can end before its last actions: they don’t fit, so they are skipped.'
        )}
      </Box>
      {levels.map(
        ({ level }) =>
          !!plays[level]?.leftOut.count && (
            <Box
              key={`${level}-left-out`}
              component="span"
              sx={{ gridColumn: '1 / -1', color: 'warning.main' }}
            >
              {t('teamOpt.timing.skillSkips', {
                defaultValue: '{{skill}} skips: {{actions}}',
                skill: playerSkillLabel(t, level),
                actions: plays[level].leftOut.text,
              })}
            </Box>
          )
      )}
    </Box>
  )
}

/** The player skill with its choices side by side, for a settings column */
export function PlayerSkillChoice({
  timing,
  onChange,
  disabled,
}: {
  timing: RotationTimingSettings
  onChange: (next: RotationTimingSettings) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [skill, choose] = usePlayerSkill(timing, onChange)
  return (
    <Segmented
      size="small"
      fullWidth
      value={skill}
      onChange={choose}
      aria-label={t('teamOpt.timing.skill', 'Player skill')}
      options={PLAYER_SKILLS.map((value) => ({
        value,
        label: playerSkillLabel(t, value),
        tip: playerSkillNote(t, value),
        disabled,
      }))}
    />
  )
}

/**
 * How the rotation is played: Pro (every input on its earliest frame, the default) or later as
 * people play (Normal, Casual). A pill on the rotation's line, an outlined button in the writer.
 */
export function PlayerSkillDropdown({
  timing,
  onChange,
  playAt,
  disabled,
  variant = 'pill',
}: {
  timing: RotationTimingSettings
  onChange: (next: RotationTimingSettings) => void
  /** Plays the rotation at a player skill, for the menu to tell how long it takes at each */
  playAt?: PlayAtSkill
  disabled?: boolean
  variant?: 'pill' | 'outlined'
}) {
  const { t } = useTranslation('page_team')
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [isShown, setShown] = useState(false)
  const [skill, choose] = usePlayerSkill(timing, onChange)
  const plays = useSkillPlays(isShown, skill, playAt)
  // (it grows by what is left out: kept on the screen)
  const popover = useRef<PopoverActions>(null)
  useEffect(() => popover.current?.updatePosition(), [plays])
  const label = playerSkillLabel(t, skill)
  const title = t('teamOpt.timing.skill', 'Player skill')
  return (
    <>
      <Tooltip
        arrow
        title={menu ? '' : `${title}: ${label}. ${playerSkillNote(t, skill)}.`}
        placement="top"
      >
        <span>
          <TimingButton
            variant={variant}
            Icon={SportsEsportsRoundedIcon}
            label={label}
            name={title}
            edited={skill !== 'pro'}
            accent
            open={!!menu}
            disabled={disabled}
            onClick={setMenu}
          />
        </span>
      </Tooltip>
      <Menu
        action={popover}
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': title }}
        slotProps={{ paper: { sx: { width: 340, mt: 0.5 } } }}
        TransitionProps={{
          onEntered: () => setShown(true),
          onExit: () => setShown(false),
        }}
      >
        <MenuHead>
          {title}
          {playAt &&
            ` · ${t('teamOpt.timing.skillPick', 'pick the time closest to yours')}`}
        </MenuHead>
        {PLAYER_SKILLS.map((s) => (
          <MenuChoice
            key={s}
            selected={s === skill}
            name={playerSkillLabel(t, s)}
            note={(playAt ? playerSkillHow : playerSkillNote)(t, s)}
            aside={
              plays[s]?.seconds === undefined
                ? undefined
                : `${plays[s].seconds.toFixed(1)} s`
            }
            caution={
              plays[s]?.leftOut.count
                ? leftOutTitle(t, plays[s].leftOut.count)
                : undefined
            }
            isDefault={s === 'pro'}
            onClick={() => {
              setMenu(null)
              choose(s)
            }}
          />
        ))}
        <Divider sx={{ my: '6px !important' }} />
        <LatenessTable
          skill={skill}
          swapFrames={timing.swapFrames ?? DEFAULT_SWAP_FRAMES}
          plays={plays}
        />
      </Menu>
    </>
  )
}
