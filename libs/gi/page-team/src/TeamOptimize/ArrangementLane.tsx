import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import PauseRoundedIcon from '@mui/icons-material/PauseRounded'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import { alpha, Box, ButtonBase, Tooltip } from '@mui/material'
import type { Theme } from '@mui/material/styles'
import type { CSSProperties, ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { Tap } from './arrangementModel'
import { secondTap } from './arrangementModel'
import { SharedTipsContext } from './sharedTips'
import { focusSx, numSx, quickSx, tokens } from './ui'

/** The strip naming a region (an action, a wait, the hits off the field) */
export const HEADER = 14

/** Where a region sits, and how far along that is (its name follows the view: `--at`) */
const placed = (left: string, width: string) => {
  const fraction = left.endsWith('%')
    ? Number.parseFloat(left) / 100
    : Number.NaN
  return {
    left,
    width,
    ...(Number.isFinite(fraction) && { '--at': fraction }),
  } as CSSProperties
}
const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ')

/** A member's colour for its lane's regions (`timelineSx`), on the lane */
export const laneVars = (theme: Theme, color: string) =>
  ({
    '--lane': color,
    '--lane-ink': theme.palette.getContrastText(color),
    '--lane-05': alpha(color, 0.05),
    '--lane-08': alpha(color, 0.08),
    '--lane-15': alpha(color, 0.15),
    '--lane-22': alpha(color, 0.22),
    '--lane-24': alpha(color, 0.24),
    '--lane-30': alpha(color, 0.3),
    '--lane-50': alpha(color, 0.5),
    '--lane-55': alpha(color, 0.55),
    '--lane-85': alpha(color, 0.85),
  }) as CSSProperties

/**
 * The look of everything there are many of on a timeline, on what holds them: plain elements with a
 * class, only their place and colour their own. A styled component for each (a few hundred, drawn
 * again with every rotation used) kept the page busy far longer than the rest of it.
 */
export const timelineSx = (theme: Theme) => {
  const ink = theme.palette.text.primary
  const faint = theme.palette.text.secondary
  const radius = +theme.shape.borderRadius
  const strip = {
    height: HEADER,
    // (kept in view while the strip is scrolled past its start: `--view-left` and `--plot-w`, the
    // strip's, set as it scrolls)
    paddingLeft:
      'calc(4px + max(0px, var(--view-left, 0px) - var(--plot-w, 0px) * var(--at, 1)))',
    paddingRight: '4px',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    lineHeight: `${HEADER}px`,
  } as const
  const box = { position: 'absolute', top: 4, bottom: 4 } as const
  const drawing = {
    position: 'absolute',
    left: 0,
    top: HEADER,
    width: '100%',
    height: `calc(100% - ${HEADER}px)`,
    overflow: 'visible',
    pointerEvents: 'none',
  } as const
  return {
    '& .tl-second': {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: '1px',
      backgroundColor: alpha(ink, 0.05),
    },
    '& .tl-wave': drawing,
    '& .tl-wave circle': { stroke: theme.palette.contentDark.main },
    '& .tl-caret': {
      position: 'absolute',
      bottom: 1,
      width: 6,
      height: 5,
      marginLeft: '-3px',
      clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
    },
    '& .tl-region': {
      ...box,
      borderRadius: '4px',
      overflow: 'hidden',
      containerType: 'inline-size',
      containerName: 'region',
      backgroundColor: 'var(--lane-15)',
      boxShadow: 'inset 0 0 0 1px var(--lane-50)',
      zIndex: 1,
      '&.is-muted': {
        backgroundColor: 'var(--lane-08)',
        boxShadow: 'inset 0 0 0 1px var(--lane-30)',
      },
      '&.is-strong': { backgroundColor: 'var(--lane-24)' },
      '&.is-edited': {
        boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}`,
      },
      '&.is-selected': {
        boxShadow: `0 0 0 2px ${theme.palette.background.default}, 0 0 0 4px ${theme.palette.primary.main}`,
        zIndex: 2,
      },
    },
    '& .tl-strip': {
      ...strip,
      position: 'absolute',
      inset: '0 0 auto 0',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: '6px',
      margin: 0,
      paddingTop: 0,
      paddingBottom: 0,
      border: 0,
      borderRadius: 0,
      outline: 0,
      boxSizing: 'border-box',
      appearance: 'none',
      cursor: 'pointer',
      userSelect: 'none',
      WebkitTapHighlightColor: 'transparent',
      fontSize: 10.5,
      fontWeight: 700,
      color: 'var(--lane-ink)',
      backgroundColor: 'var(--lane-55)',
      containerType: 'inline-size',
      ...quickSx,
      '&[data-opens]': { backgroundColor: 'var(--lane-85)' },
      '&:focus-visible': focusSx['&.Mui-focusVisible, &:focus-visible'],
      '@container region (max-width: 26px)': {
        paddingLeft: 0,
        paddingRight: 0,
        justifyContent: 'center',
        fontSize: 9,
        letterSpacing: '-0.04em',
      },
    },
    '& .is-muted > .tl-strip': {
      color: faint,
      backgroundColor: 'var(--lane-22)',
    },
    '& .tl-region > .tl-strip[data-opens]:hover': {
      backgroundColor: 'var(--lane)',
    },
    '& .tl-label': {
      minWidth: 0,
      overflow: 'hidden',
      fontFamily: 'ui-monospace, monospace',
      '@container (max-width: 3px)': { visibility: 'hidden' },
    },
    '& .tl-full': { '@container (max-width: 40px)': { display: 'none' } },
    '& .tl-short': {
      display: 'none',
      '@container (max-width: 40px)': { display: 'inline' },
    },
    '& .tl-name': {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      fontWeight: 600,
      opacity: 0.85,
      '@container (max-width: 150px)': { display: 'none' },
    },
    '& .tl-aside': {
      marginLeft: 'auto',
      flexShrink: 0,
      fontWeight: 600,
      opacity: 0.8,
      ...numSx,
      '@container (max-width: 72px)': { display: 'none' },
    },
    '& .tl-wait': {
      ...box,
      minWidth: 3,
      borderRadius: '4px',
      overflow: 'hidden',
      backgroundColor: alpha(faint, 0.05),
      boxShadow: `inset 0 0 0 1px ${alpha(faint, 0.35)}`,
      zIndex: 1,
      '&.is-energy': {
        backgroundColor: 'var(--lane-05)',
        boxShadow: 'inset 0 0 0 1px var(--lane-55)',
      },
    },
    '& .tl-wait-strip': {
      ...strip,
      display: 'flex',
      alignItems: 'center',
      gap: '3px',
      fontSize: 10,
      fontWeight: 700,
      color: faint,
      backgroundImage: `repeating-linear-gradient(135deg, ${alpha(faint, 0.2)} 0 4px, transparent 4px 8px)`,
      ...numSx,
      '& svg': { fontSize: 11, flexShrink: 0 },
    },
    '& .is-energy > .tl-wait-strip': {
      color: 'var(--lane)',
      backgroundImage:
        'repeating-linear-gradient(135deg, var(--lane-30) 0 4px, transparent 4px 8px)',
    },
    '& .tl-idle': { ...box, overflow: 'hidden', pointerEvents: 'none' },
    '& .tl-idle-names': {
      ...strip,
      textOverflow: 'ellipsis',
      fontSize: 10,
      fontWeight: 500,
      color: faint,
      opacity: 0.6,
    },
    '& .tl-swap': {
      position: 'absolute',
      top: 4,
      display: 'flex',
      justifyContent: 'flex-end',
      overflow: 'hidden',
      borderRadius: `${radius}px`,
      color: faint,
      background: alpha(ink, 0.14),
      boxShadow: `inset 0 0 0 1px ${alpha(ink, 0.18)}`,
      zIndex: 1,
      // (the wait for the swap cooldown, hatched, then the swap itself)
      '&.is-waited': {
        background: `linear-gradient(90deg, transparent 0 var(--waited), ${alpha(ink, 0.14)} var(--waited)), repeating-linear-gradient(135deg, ${alpha(ink, 0.12)} 0 4px, transparent 4px 8px)`,
      },
      // (the icon, centred on the swap itself; hidden when it would not fit)
      '& > span': {
        width: 'calc(100% - var(--waited))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        containerType: 'inline-size',
      },
      '& svg': {
        fontSize: 10,
        '@container (max-width: 11px)': { display: 'none' },
      },
    },
    // Energy reaching a gauge: a dot (particles), or a diamond (flat, from a weapon, set or kit)
    '& .tl-energy': {
      position: 'absolute',
      borderRadius: '50%',
      backgroundColor: theme.palette.contentDark.main,
      boxShadow: `inset 0 0 0 1px var(--of), 0 0 0 1px ${theme.palette.contentDark.main}`,
      zIndex: 1,
      '&.is-caught': {
        backgroundColor: 'var(--of)',
        boxShadow: `0 0 0 1.5px ${theme.palette.contentDark.main}`,
      },
      '&.is-flat': {
        borderRadius: '1px',
        transform: 'rotate(45deg)',
      },
      '&.is-skipped': {
        width: 6,
        height: 6,
        margin: '-3px',
        border: '1px dashed var(--of)',
        boxShadow: 'none',
        opacity: 0.8,
      },
    },
    '& .tl-cast': {
      position: 'absolute',
      width: 10,
      marginLeft: '-5px',
      zIndex: 1,
      '& > span': {
        position: 'absolute',
        right: 7,
        top: 1,
        padding: '0 3px',
        borderRadius: `${0.75 * radius}px`,
        fontSize: 9.5,
        fontWeight: 700,
        lineHeight: '13px',
        whiteSpace: 'nowrap',
        ...numSx,
        color: faint,
        backgroundColor: alpha(theme.palette.contentDark.main, 0.85),
      },
      '&.is-short > span': { color: theme.palette.error.main },
    },
  }
}

export type TimelineGroup = 'team' | 'buffs'

const groupListeners = new Set<() => void>()
const readGroups = () => {
  try {
    return localStorage.getItem('timeline_groups') ?? ''
  } catch {
    return ''
  }
}
const subscribeGroups = (listener: () => void) => {
  groupListeners.add(listener)
  return () => {
    groupListeners.delete(listener)
  }
}

/** Which track groups under the lanes are open (closed until opened, kept on this device) */
export function useTimelineGroups() {
  const raw = useSyncExternalStore(subscribeGroups, readGroups, () => '')
  const open = (group: TimelineGroup) => raw.split(',').includes(group)
  const toggle = useCallback(
    (group: TimelineGroup) => {
      const groups = new Set(raw.split(',').filter(Boolean))
      if (groups.has(group)) groups.delete(group)
      else groups.add(group)
      try {
        if (groups.size)
          localStorage.setItem('timeline_groups', [...groups].join(','))
        else localStorage.removeItem('timeline_groups')
      } catch {
        // (kept for this visit only)
      }
      for (const listener of groupListeners) listener()
    },
    [raw]
  )
  return { open, toggle }
}

/**
 * Double-taps on a touch screen, counted from its taps: a phone's browser may zoom on one
 * instead of sending a double click (a mouse keeps its own double click)
 */
export function useDoubleTap() {
  const pointer = useRef('mouse')
  const last = useRef<Tap>()
  return useMemo(
    () => ({
      /** On the area: what pressed (a mouse, a pen or a touch) */
      onPointerDown: (e: { pointerType: string }) => {
        pointer.current = e.pointerType
      },
      /** This click a touch's second tap (counted once: a third tap starts again) */
      second: (e: { timeStamp: number; clientX: number; clientY: number }) => {
        if (pointer.current !== 'touch') return false
        const tap = { time: e.timeStamp, x: e.clientX, y: e.clientY }
        const done = secondTap(last.current, tap)
        last.current = done ? undefined : tap
        return done
      },
      /** A double click from taps: already opened by the second tap */
      touch: () => pointer.current === 'touch',
    }),
    []
  )
}
export const TapContext = createContext<
  ReturnType<typeof useDoubleTap> | undefined
>(undefined)

/** A finger, not a pointer: controls big enough to tap */
export const coarse = '@media (pointer: coarse)'

/** A screen with no pointer to hover with */
export const touchScreen = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(hover: none)').matches

const controlSx = {
  minHeight: 26,
  [coarse]: { minHeight: 34 },
  borderRadius: tokens.radius.control,
  border: `1px solid ${tokens.hairlineStrong}`,
  color: 'text.secondary',
  ...quickSx,
  ...focusSx,
  '&:hover': { bgcolor: tokens.hover, color: 'text.primary' },
  '&.Mui-disabled': { opacity: 0.4 },
} as const

function IconControl({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip arrow disableInteractive title={label}>
      <span>
        <ButtonBase
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          sx={{
            ...controlSx,
            width: 26,
            '& svg': { fontSize: 16 },
            [coarse]: { minHeight: 34, width: 34, '& svg': { fontSize: 19 } },
          }}
        >
          {children}
        </ButtonBase>
      </span>
    </Tooltip>
  )
}

/** Play the rotation from the playhead (⌘ or Ctrl with the wheel, or a pinch, zooms the strip) */
export function TimelineControls({
  playing,
  onPlay,
}: {
  playing: boolean
  onPlay: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <IconControl
      label={
        playing
          ? t('teamOpt.timeline.pause', 'Pause')
          : t('teamOpt.timeline.play', 'Play the rotation')
      }
      onClick={onPlay}
    >
      {playing ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}
    </IconControl>
  )
}

/**
 * The hits in a region, one line a frame by its biggest hit's damage (all alike without figures),
 * mirrored about the middle like a recording's waveform, each in its damage's colour; the hit at
 * the playhead white, a hit applying its element beaded in that element's colour
 */
export function Waveform({
  start,
  end,
  marks,
  glyphs,
  top,
  color,
  picked,
}: {
  start: number
  end: number
  /**
   * Each frame's hits: their damage, the colour of the element they apply, their damage's colour
   * (else the region's), and the colour of the reaction that application set off (its bead's ring)
   */
  marks: readonly (readonly [number, number, string?, string?, string?])[]
  /** The reactions' own damage it set off: a caret each along the bottom, in the reaction's colour */
  glyphs?: readonly {
    frame: number
    key: string
    color: string
    opacity: number
  }[]
  top: number
  color: string
  picked?: number
}) {
  const length = Math.max(1, end - start)
  const at = (frame: number) => ((frame - start) / length) * 1000
  return (
    <>
      <svg
        className="tl-wave"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        aria-hidden
      >
        <line
          x1="0"
          x2="1000"
          y1="50"
          y2="50"
          stroke={color}
          strokeOpacity="0.28"
          vectorEffect="non-scaling-stroke"
        />
        {marks.map(([frame, damage, , hue]) => {
          const x = at(frame)
          // (eased a little: a mid-sized hit still reads beside one much bigger, and the biggest
          // stays clear of the strip)
          const half = top > 0 ? Math.max(3, (damage / top) ** 0.7 * 40) : 14
          const on = frame === picked
          return (
            <line
              key={frame}
              x1={x}
              x2={x}
              y1={50 - half}
              y2={50 + half}
              stroke={on ? '#ffffff' : (hue ?? color)}
              strokeWidth={on ? 3 : 2}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </svg>
      {/* (its own drawing, not stretched: the beads stay round) */}
      {marks.some((m) => m[2]) && (
        <svg className="tl-wave" aria-hidden>
          {marks.map(
            ([frame, , applied, , ring]) =>
              applied && (
                <circle
                  key={frame}
                  cx={`${at(frame) / 10}%`}
                  cy="50%"
                  r="2.75"
                  fill={applied}
                  strokeWidth={ring ? 1.6 : 1.25}
                  {...(ring && { style: { stroke: ring } })}
                />
              )
          )}
        </svg>
      )}
      {/* (its own drawing too: the carets keep their shape) */}
      {!!glyphs?.length && (
        <div className="tl-wave" aria-hidden>
          {glyphs.map((g) => (
            <span
              key={`${g.frame}-${g.key}`}
              className="tl-caret"
              style={{
                left: `${at(g.frame) / 10}%`,
                backgroundColor: g.color,
                opacity: g.opacity,
              }}
            />
          ))}
        </div>
      )}
    </>
  )
}

/**
 * An action as a region: a strip naming it over its member’s hits as a waveform. A click moves
 * the playhead; a double click or double-tap (or Enter) on the strip opens its step, on a hit
 * that hit
 */
export function Region({
  left,
  width,
  label,
  short,
  name,
  aside,
  strong,
  pressable,
  selected,
  edited,
  muted,
  tooltip,
  ariaLabel,
  onPick,
  onOpen,
  children,
}: {
  left: string
  width: string
  label: ReactNode
  /** The label where the region is narrow (its text without the brackets) */
  short?: ReactNode
  /** The action's name, beside its text where the region is wide enough */
  name?: ReactNode
  aside?: ReactNode
  /** A Burst: its body a little fuller */
  strong?: boolean
  /** It has a step to open (an automatic entry has none) */
  pressable: boolean
  selected: boolean
  edited: boolean
  /** A written wait or a state the member is in, not an action: its strip tinted, not solid */
  muted?: boolean
  tooltip: () => ReactNode
  ariaLabel: string
  onPick: () => void
  onOpen: () => void
  children?: ReactNode
}) {
  const tap = useContext(TapContext)
  const tips = useContext(SharedTipsContext)
  return (
    <div
      className={classes(
        'tl-region',
        strong && 'is-strong',
        muted && 'is-muted',
        edited && 'is-edited',
        selected && 'is-selected'
      )}
      style={placed(left, width)}
    >
      <button
        type="button"
        className="tl-strip"
        {...tips?.of(tooltip)}
        aria-disabled={!pressable}
        aria-label={ariaLabel}
        aria-pressed={selected}
        data-opens={pressable || undefined}
        onClick={(e) => {
          if (pressable && tap?.second(e)) return onOpen()
          onPick()
          tips?.tap(e)
        }}
        onDoubleClick={() => {
          if (pressable && !tap?.touch()) onOpen()
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !pressable) return
          e.preventDefault()
          e.stopPropagation()
          onOpen()
        }}
      >
        <span className="tl-label">
          <span className="tl-full">{label}</span>
          <span className="tl-short">{short ?? label}</span>
        </span>
        {name && <span className="tl-name">{name}</span>}
        {aside && <span className="tl-aside">{aside}</span>}
      </button>
      {children}
    </div>
  )
}

/**
 * A wait as a region: a hatched strip saying how long (in the waiting member's colour for its
 * Energy, neutral for a cooldown), over the hits that still land while the member stands idle
 */
export function WaitRegion({
  left,
  width,
  energy,
  label,
  ariaLabel,
  tooltip,
  children,
}: {
  left: string
  width: string
  energy: boolean
  label: ReactNode
  ariaLabel: string
  tooltip: () => ReactNode
  children?: ReactNode
}) {
  const tips = useContext(SharedTipsContext)
  return (
    <div
      role="img"
      className={classes('tl-wait', energy && 'is-energy')}
      style={placed(left, width)}
      {...tips?.of(tooltip)}
      aria-label={ariaLabel}
    >
      <div className="tl-wait-strip">{label}</div>
      {children}
    </div>
  )
}

/**
 * A member's hits outside its own actions (its summons, its effects off the field): no box, only
 * their faint name and ticks, so the actions stand out; the pointer goes through to the hits
 */
export function IdleRegion({
  left,
  width,
  label,
  children,
}: {
  left: string
  width: string
  label: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="tl-idle" style={placed(left, width)}>
      <div className="tl-idle-names">{label}</div>
      {children}
    </div>
  )
}

/** A Burst on the markers row: a diamond in its member's colour, named while there is room */
export function BurstMarker({
  left,
  room,
  color,
  label,
  tooltip,
}: {
  left: string
  /** How far its name may run: to the next marker (% of the view) */
  room: number
  color: string
  label: ReactNode
  tooltip: () => ReactNode
}) {
  const tips = useContext(SharedTipsContext)
  return (
    <Box
      {...tips?.of(tooltip)}
      style={{ left, maxWidth: `calc(${room}% - 4px)` }}
      sx={{
        position: 'absolute',
        top: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        ml: '-4.5px',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        fontSize: 10.5,
        fontWeight: 600,
        lineHeight: '13px',
        color: 'text.secondary',
        cursor: 'default',
        '&::before': {
          content: '""',
          flexShrink: 0,
          width: 7,
          height: 7,
          mx: '1px',
          transform: 'rotate(45deg)',
          bgcolor: color,
        },
      }}
    >
      {label}
    </Box>
  )
}

/**
 * A wait on the markers row: a flag in the waiting member's colour for its Energy, neutral for a
 * cooldown or a swap; pressed, it moves the playhead there
 */
export function WaitMarker({
  left,
  room,
  color,
  energy,
  label,
  tooltip,
  onPress,
}: {
  left: string
  room: number
  color: string
  energy: boolean
  label: ReactNode
  tooltip: () => ReactNode
  onPress: () => void
}) {
  const tips = useContext(SharedTipsContext)
  return (
    <ButtonBase
      {...tips?.of(tooltip)}
      onClick={(e) => {
        onPress()
        tips?.tap(e)
      }}
      style={{ left, maxWidth: `calc(${room}% - 3px)` }}
      sx={(theme) => {
        const tint = energy ? color : theme.palette.text.secondary
        return {
          position: 'absolute',
          bottom: 2,
          minWidth: 6,
          height: 14,
          pl: 0.5,
          pr: 0.75,
          gap: 0.375,
          justifyContent: 'flex-start',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          borderRadius: '0 3px 3px 0',
          borderLeft: `2px solid ${tint}`,
          fontSize: 10,
          fontWeight: 700,
          lineHeight: '14px',
          color: energy ? color : 'text.secondary',
          bgcolor: alpha(tint, energy ? 0.14 : 0.08),
          ...numSx,
          ...focusSx,
          '& svg': { fontSize: 11, flexShrink: 0 },
        }
      }}
    >
      {label}
    </ButtonBase>
  )
}

/** A track group's header in the name column: opens or closes the group */
export function GroupToggle({
  open,
  label,
  count,
  onToggle,
}: {
  open: boolean
  label: ReactNode
  count: number
  onToggle: () => void
}) {
  return (
    <ButtonBase
      aria-expanded={open}
      onClick={onToggle}
      sx={{
        width: '100%',
        height: '100%',
        justifyContent: 'flex-start',
        gap: 0.5,
        fontSize: 12,
        fontWeight: 650,
        whiteSpace: 'nowrap',
        color: 'text.secondary',
        ...quickSx,
        ...focusSx,
        '&:hover': { color: 'text.primary' },
        '& svg': {
          fontSize: 16,
          transition: 'transform .15s',
          transform: open ? 'none' : 'rotate(-90deg)',
        },
      }}
    >
      <ExpandMoreRoundedIcon />
      {label}
      <Box
        component="span"
        sx={{ ml: 'auto', pr: 0.5, fontWeight: 500, opacity: 0.7, ...numSx }}
      >
        {count}
      </Box>
    </ButtonBase>
  )
}
