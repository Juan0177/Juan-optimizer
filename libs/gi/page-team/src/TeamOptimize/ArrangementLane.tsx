import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import PauseRoundedIcon from '@mui/icons-material/PauseRounded'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import { alpha, Box, ButtonBase, Tooltip } from '@mui/material'
import type { ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { Tap } from './arrangementModel'
import { secondTap } from './arrangementModel'
import { focusSx, numSx, quickSx, tokens } from './ui'

/** The strip naming a region (an action, a wait, the hits off the field) */
export const HEADER = 14

/**
 * A region's name kept in view while the strip is scrolled past its start (`--view-left` and
 * `--plot-w`, the strip's, set on the timeline as it scrolls): its padding, from where it sits
 */
const followView = (left: string) => {
  const fraction = left.endsWith('%')
    ? Number.parseFloat(left) / 100
    : Number.NaN
  return Number.isFinite(fraction)
    ? `calc(4px + max(0px, var(--view-left, 0px) - var(--plot-w, 0px) * ${fraction}))`
    : '4px'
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

// (the tooltip a tap opened: the next tap closes it)
let closeTapTip: (() => void) | undefined
/**
 * A tooltip a tap opens for a moment on a touch screen, where there is no hover (and a press and
 * hold is not found); a mouse keeps its hover
 */
export function useTapTip(ms = 2600) {
  const [touch] = useState(touchScreen)
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const show = useCallback(() => {
    closeTapTip?.()
    const close = () => {
      clearTimeout(timer.current)
      setOpen(false)
    }
    closeTapTip = close
    setOpen(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(close, ms)
  }, [ms])
  if (!touch) return { tip: {}, show: undefined }
  return {
    tip: {
      open,
      onClose: () => setOpen(false),
      disableHoverListener: true,
      disableFocusListener: true,
      disableTouchListener: true,
    },
    show,
  }
}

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
      <Box
        component="svg"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        aria-hidden
        sx={{
          position: 'absolute',
          left: 0,
          top: HEADER,
          width: '100%',
          height: `calc(100% - ${HEADER}px)`,
          overflow: 'visible',
          pointerEvents: 'none',
        }}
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
      </Box>
      {/* (its own drawing, not stretched: the beads stay round) */}
      {marks.some((m) => m[2]) && (
        <Box
          component="svg"
          aria-hidden
          sx={(theme) => ({
            position: 'absolute',
            left: 0,
            top: HEADER,
            width: '100%',
            height: `calc(100% - ${HEADER}px)`,
            overflow: 'visible',
            pointerEvents: 'none',
            '& circle': { stroke: theme.palette.contentDark.main },
          })}
        >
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
        </Box>
      )}
      {/* (its own drawing too: the carets keep their shape) */}
      {!!glyphs?.length && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            left: 0,
            top: HEADER,
            width: '100%',
            height: `calc(100% - ${HEADER}px)`,
            pointerEvents: 'none',
          }}
        >
          {glyphs.map((g) => (
            <Box
              key={`${g.frame}-${g.key}`}
              component="span"
              sx={{
                position: 'absolute',
                left: `${at(g.frame) / 10}%`,
                bottom: 1,
                width: 6,
                height: 5,
                ml: '-3px',
                bgcolor: g.color,
                opacity: g.opacity,
                clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
              }}
            />
          ))}
        </Box>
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
  color,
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
  color: string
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
  tooltip: ReactNode
  ariaLabel: string
  onPick: () => void
  onOpen: () => void
  children?: ReactNode
}) {
  const tap = useContext(TapContext)
  const tapTip = useTapTip()
  return (
    <Box
      sx={(theme) => ({
        position: 'absolute',
        top: 4,
        bottom: 4,
        left,
        width,
        borderRadius: '4px',
        overflow: 'hidden',
        containerType: 'inline-size',
        containerName: 'region',
        bgcolor: alpha(color, strong ? 0.24 : muted ? 0.08 : 0.15),
        boxShadow: selected
          ? `0 0 0 2px ${theme.palette.background.default}, 0 0 0 4px ${theme.palette.primary.main}`
          : edited
            ? `inset 0 0 0 2px ${theme.palette.primary.main}`
            : `inset 0 0 0 1px ${alpha(color, muted ? 0.3 : 0.5)}`,
        zIndex: selected ? 2 : 1,
      })}
    >
      <Tooltip arrow disableInteractive title={tooltip} {...tapTip.tip}>
        <ButtonBase
          aria-disabled={!pressable}
          disableRipple
          aria-label={ariaLabel}
          aria-pressed={selected}
          data-opens={pressable || undefined}
          onClick={(e) => {
            if (pressable && tap?.second(e)) return onOpen()
            onPick()
            tapTip.show?.()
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
          sx={(theme) => ({
            position: 'absolute',
            inset: '0 0 auto 0',
            height: HEADER,
            px: 0.5,
            pl: followView(left),
            gap: 0.75,
            justifyContent: 'flex-start',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            fontSize: 10.5,
            fontWeight: 700,
            lineHeight: `${HEADER}px`,
            color: muted
              ? 'text.secondary'
              : theme.palette.getContrastText(color),
            bgcolor: alpha(color, muted ? 0.22 : pressable ? 0.85 : 0.55),
            containerType: 'inline-size',
            ...quickSx,
            ...focusSx,
            '&:hover': pressable ? { bgcolor: color } : {},
            '& .region-label': {
              minWidth: 0,
              overflow: 'hidden',
              fontFamily: 'ui-monospace, monospace',
            },
            '& .region-name': {
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              fontWeight: 600,
              opacity: 0.85,
            },
            '@container (max-width: 150px)': {
              '& .region-name': { display: 'none' },
            },
            '& .region-aside': {
              ml: 'auto',
              flexShrink: 0,
              fontWeight: 600,
              opacity: 0.8,
              ...numSx,
            },
            '@container (max-width: 72px)': {
              '& .region-aside': { display: 'none' },
            },
            '& .region-short': { display: 'none' },
            '@container (max-width: 40px)': {
              '& .region-full': { display: 'none' },
              '& .region-short': { display: 'inline' },
            },
            '@container region (max-width: 26px)': {
              px: 0,
              justifyContent: 'center',
              fontSize: 9,
              letterSpacing: '-0.04em',
            },
            '@container (max-width: 3px)': {
              '& .region-label': { visibility: 'hidden' },
            },
          })}
        >
          <span className="region-label">
            <span className="region-full">{label}</span>
            <span className="region-short">{short ?? label}</span>
          </span>
          {name && <span className="region-name">{name}</span>}
          {aside && <span className="region-aside">{aside}</span>}
        </ButtonBase>
      </Tooltip>
      {children}
    </Box>
  )
}

/**
 * A wait as a region: a hatched strip saying how long (in the waiting member's colour for its
 * Energy, neutral for a cooldown), over the hits that still land while the member stands idle
 */
export function WaitRegion({
  left,
  width,
  color,
  energy,
  label,
  ariaLabel,
  tooltip,
  children,
}: {
  left: string
  width: string
  color: string
  energy: boolean
  label: ReactNode
  ariaLabel: string
  tooltip: ReactNode
  children?: ReactNode
}) {
  const tapTip = useTapTip()
  return (
    <Tooltip arrow disableInteractive title={tooltip} {...tapTip.tip}>
      <Box
        aria-label={ariaLabel}
        onClick={tapTip.show}
        sx={(theme) => {
          const tint = energy ? color : theme.palette.text.secondary
          return {
            position: 'absolute',
            top: 4,
            bottom: 4,
            left,
            width,
            minWidth: 3,
            borderRadius: '4px',
            overflow: 'hidden',
            bgcolor: alpha(tint, 0.05),
            boxShadow: `inset 0 0 0 1px ${alpha(tint, energy ? 0.55 : 0.35)}`,
            zIndex: 1,
            '& .wait-strip': {
              height: HEADER,
              px: 0.5,
              pl: followView(left),
              display: 'flex',
              alignItems: 'center',
              gap: 0.375,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              fontSize: 10,
              fontWeight: 700,
              lineHeight: `${HEADER}px`,
              color: energy ? color : 'text.secondary',
              backgroundImage: `repeating-linear-gradient(135deg, ${alpha(tint, energy ? 0.3 : 0.2)} 0 4px, transparent 4px 8px)`,
              ...numSx,
              '& svg': { fontSize: 11, flexShrink: 0 },
            },
          }
        }}
      >
        <Box className="wait-strip">{label}</Box>
        {children}
      </Box>
    </Tooltip>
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
    <Box
      sx={{
        position: 'absolute',
        top: 4,
        bottom: 4,
        left,
        width,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <Box
        sx={{
          height: HEADER,
          px: 0.5,
          pl: followView(left),
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
          fontSize: 10,
          fontWeight: 500,
          lineHeight: `${HEADER}px`,
          color: 'text.secondary',
          opacity: 0.6,
        }}
      >
        {label}
      </Box>
      {children}
    </Box>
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
  tooltip: ReactNode
}) {
  const tapTip = useTapTip()
  return (
    <Tooltip arrow disableInteractive title={tooltip} {...tapTip.tip}>
      <Box
        onClick={tapTip.show}
        sx={{
          position: 'absolute',
          left,
          top: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          maxWidth: `calc(${room}% - 4px)`,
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
    </Tooltip>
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
  tooltip: ReactNode
  onPress: () => void
}) {
  const tapTip = useTapTip()
  return (
    <Tooltip arrow disableInteractive title={tooltip} {...tapTip.tip}>
      <ButtonBase
        onClick={() => {
          onPress()
          tapTip.show?.()
        }}
        sx={(theme) => {
          const tint = energy ? color : theme.palette.text.secondary
          return {
            position: 'absolute',
            left,
            bottom: 2,
            maxWidth: `calc(${room}% - 3px)`,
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
    </Tooltip>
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
