/**
 * Motion shared by the Team optimize and KQM tabs (see DESIGN.md): the curves, the press, the
 * pointer's light on a tile, numbers that roll to their new value, and the run's progress beam.
 * CSS and requestAnimationFrame only: frames write to the DOM directly, never through React state.
 */
import { giTokens, isHolidaySeason } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'
import {
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

export const ease = {
  /** Fast start, no bounce: entrances, lifts, reveals */
  silk: 'cubic-bezier(.2,.8,.2,1)',
  /** A slight overshoot: thumbs, pops, checks */
  spring: 'cubic-bezier(.34,1.32,.64,1)',
  snap: 'cubic-bezier(.22,1,.36,1)',
} as const

export const reducedMotion = '@media (prefers-reduced-motion: reduce)'
/** A mouse or trackpad: hover effects that a touch would leave stuck */
export const finePointer = '@media (hover: hover) and (pointer: fine)'

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A press: the control gives a little under the finger (its transition is in `quickSx`) */
export const pressSx = {
  '&:active:not(.Mui-disabled)': { transform: 'scale(.968)' },
} as const

/** The pointer's position on the element, as `--mx` / `--my` (for `spotlightSx`) */
export function trackPointer(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const el = e.currentTarget
  const box = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${e.clientX - box.left}px`)
  el.style.setProperty('--my', `${e.clientY - box.top}px`)
}

/** A soft light under the pointer (`trackPointer` on the element; it must be positioned) */
export const spotlightSx = (color: string = giTokens.parchment, size = 280) =>
  ({
    '&::before': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      pointerEvents: 'none',
      opacity: 0,
      transition: 'opacity .3s',
      background: `radial-gradient(${size}px circle at var(--mx, 50%) var(--my, 50%), ${alpha(color, 0.075)}, transparent 62%)`,
    },
    [finePointer]: { '&:hover::before': { opacity: 1 } },
  }) as const

/**
 * Something arriving: a fade and a short rise, after `delay` ms (only while it plays: its hover and
 * press transforms work once it is in)
 */
export const riseInSx = (delay = 0) =>
  ({
    '@keyframes motionRiseIn': {
      from: { opacity: 0, transform: 'translateY(8px)' },
      to: { opacity: 1, transform: 'none' },
    },
    animation: `motionRiseIn .42s ${ease.silk} backwards`,
    animationDelay: `${delay}ms`,
    [reducedMotion]: { animation: 'none' },
  }) as const

/** A value that just arrived: a short glow that settles */
export const bloomInSx = (delay = 0) =>
  ({
    '@keyframes motionBloomIn': {
      from: { opacity: 0, transform: 'scale(.92)', filter: 'blur(2px)' },
      to: { opacity: 1, transform: 'none', filter: 'none' },
    },
    animation: `motionBloomIn .38s ${ease.spring} backwards`,
    animationDelay: `${delay}ms`,
    [reducedMotion]: { animation: 'none' },
  }) as const

/** A light that sweeps the element once as it appears (it must be positioned) */
export const sheenOnceSx = {
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    borderRadius: 'inherit',
    pointerEvents: 'none',
    background:
      'linear-gradient(105deg, transparent 35%, rgba(255, 255, 255, .07) 50%, transparent 65%)',
    backgroundSize: '260% 100%',
    animation: 'motionSheen 1.2s cubic-bezier(.3,.6,.3,1) .15s both',
  },
  '@keyframes motionSheen': {
    from: { backgroundPosition: '130% 0', opacity: 1 },
    to: { backgroundPosition: '-30% 0', opacity: 0 },
  },
  [reducedMotion]: { '&::after': { display: 'none' } },
} as const

/** A soft light passing over what is being worked out (instead of dimming it) */
export const workingSx = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    borderRadius: 'inherit',
    pointerEvents: 'none',
    background: `linear-gradient(100deg, transparent 30%, ${alpha(giTokens.parchment, 0.07)} 50%, transparent 70%)`,
    backgroundSize: '250% 100%',
    animation: 'motionWorking 1.1s linear infinite',
  },
  '@keyframes motionWorking': {
    from: { backgroundPosition: '140% 0' },
    to: { backgroundPosition: '-40% 0' },
  },
  [reducedMotion]: { '&::after': { animation: 'none', opacity: 0.5 } },
} as const

/**
 * `value`, formatted, rolling from the value it showed before (or from `from` the first time) to
 * the new one. The frames write the text directly: nothing re-renders while it rolls.
 */
export function AnimatedNumber({
  value,
  format,
  from,
  duration = 700,
  reserve,
}: {
  value: number
  format: (value: number) => string
  /** The first value shown (a fresh result: 0) */
  from?: number
  duration?: number
  /**
   * Keeps the room of the wider of the old and the new text while it rolls (lined up on that
   * side): rolling, it never pushes what is beside it
   */
  reserve?: 'start' | 'end'
}) {
  const ref = useRef<HTMLSpanElement>(null)
  // (an invisible copy of the text it rolls from: the room it keeps while rolling)
  const ghost = useRef<HTMLSpanElement>(null)
  const shown = useRef(from ?? value)
  const latestFormat = useRef(format)
  latestFormat.current = format
  useLayoutEffect(() => {
    const el = ref.current
    const start = shown.current
    if (!el || start === value || !Number.isFinite(start + value)) {
      shown.current = value
      return undefined
    }
    if (prefersReducedMotion()) {
      shown.current = value
      el.textContent = latestFormat.current(value)
      return undefined
    }
    const began = performance.now()
    let frame = 0
    const step = (now: number) => {
      // (a frame may be from before the change)
      const k = Math.max(0, Math.min(1, (now - began) / duration))
      const v = start + (value - start) * (1 - (1 - k) ** 3)
      shown.current = v
      el.textContent = latestFormat.current(k < 1 ? v : value)
      if (k < 1) frame = requestAnimationFrame(step)
      else if (ghost.current) ghost.current.textContent = ''
    }
    el.textContent = latestFormat.current(start)
    if (ghost.current) ghost.current.textContent = latestFormat.current(start)
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])
  const text = format(value)
  if (!reserve) return <span ref={ref}>{text}</span>
  const layer = { gridArea: '1 / 1' } as const
  return (
    <span style={{ display: 'inline-grid', justifyItems: reserve }}>
      <span aria-hidden style={{ ...layer, visibility: 'hidden' }}>
        {text}
      </span>
      <span
        aria-hidden
        ref={ghost}
        style={{ ...layer, visibility: 'hidden' }}
      />
      <span ref={ref} style={layer}>
        {text}
      </span>
    </span>
  )
}

/**
 * The change of `value` (as a fraction of the one before) for a moment after it changes, then
 * undefined. Small changes (rounding) are not shown.
 */
export function useTransientDelta(
  value: number | undefined,
  /** What the value is of (another one: not a change) */
  scope?: string,
  ms = 2200,
  min = 0.0005
) {
  const last = useRef({ value, scope })
  // (its own timer: a later change too small to show must not keep the last one up)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const [delta, setDelta] = useState<{ value: number; id: number }>()
  useEffect(() => {
    const { value: before, scope: was } = last.current
    last.current = { value, scope }
    if (
      was !== scope ||
      before === undefined ||
      value === undefined ||
      !(before > 0) ||
      Math.abs(value / before - 1) < min
    )
      return
    setDelta({ value: value / before - 1, id: performance.now() })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setDelta(undefined), ms)
  }, [value, scope, ms, min])
  useEffect(() => () => clearTimeout(timer.current), [])
  return delta
}

/**
 * While `prefix` is set, the browser tab's title starts with it (a run's progress, seen from
 * another tab). Only its own prefix is taken off again: the page may have set a new title since.
 */
export function useTitlePrefix(prefix: string | undefined) {
  useEffect(() => {
    if (!prefix || typeof document === 'undefined') return undefined
    const added = `${prefix} · `
    document.title = `${added}${document.title}`
    return () => {
      if (document.title.startsWith(added))
        document.title = document.title.slice(added.length)
    }
  }, [prefix])
}

/** How long a run's bar says it is done, and what it found (ms) */
const FINISH_MS = 6000

/**
 * `foundAt` for a moment once a run ended with a result (the bar's completion light, and what it
 * found): when the result shown was found, as a cancelled run shows the one before it again. Ended
 * while the page was in another tab, its title says so (✓) until the page is seen again.
 */
export function useRunFinish(running: boolean, foundAt: number | undefined) {
  // (worked out while rendering: the bar goes from its last step to what was found at once)
  const [run, setRun] = useState<{
    running: boolean
    shown?: number
    finished?: number
  }>({ running, shown: foundAt })
  let { finished } = run
  if (running !== run.running || (!running && foundAt !== run.shown)) {
    const found = run.running && !running && foundAt !== run.shown
    finished = found ? foundAt : undefined
    setRun({ running, shown: running ? run.shown : foundAt, finished })
  }
  const [unseen, setUnseen] = useState(false)
  useEffect(() => {
    if (finished === undefined) return undefined
    if (document.hidden) setUnseen(true)
    const timer = setTimeout(
      () => setRun((last) => ({ ...last, finished: undefined })),
      FINISH_MS
    )
    return () => clearTimeout(timer)
  }, [finished])
  useEffect(() => {
    if (!unseen) return undefined
    const seen = () => !document.hidden && setUnseen(false)
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [unseen])
  useTitlePrefix(unseen ? '✓' : undefined)
  return finished
}

/** Where the holiday flakes of a finished run start (across the bar) and when */
const FLAKES = [
  { left: 8, delay: 0, size: 4 },
  { left: 21, delay: 220, size: 3 },
  { left: 34, delay: 90, size: 5 },
  { left: 47, delay: 300, size: 3 },
  { left: 59, delay: 40, size: 4 },
  { left: 72, delay: 260, size: 3 },
  { left: 84, delay: 130, size: 5 },
  { left: 94, delay: 340, size: 3 },
] as const

/**
 * A run's bar just finished: an emerald light along its foot, fading (in the winter holidays, a few
 * flakes drift down behind its content)
 */
export function FinishLight() {
  const holiday = isHolidaySeason()
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: -1,
        pointerEvents: 'none',
        borderRadius: 'inherit',
        background: `radial-gradient(70% 180% at 50% 120%, ${alpha(giTokens.signal, 0.22)}, transparent 70%)`,
        '&::after': {
          content: '""',
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 2,
          bgcolor: giTokens.signal,
          boxShadow: `0 0 12px ${alpha(giTokens.signal, 0.8)}`,
        },
        '@keyframes runFinish': {
          '0%': { opacity: 0 },
          '18%': { opacity: 1 },
          '100%': { opacity: 0 },
        },
        animation: 'runFinish 1.4s ease-out both',
        [reducedMotion]: { animation: 'none', opacity: 0 },
        '@keyframes runFinishFlake': {
          from: { transform: 'translate(0, -8px)' },
          to: { transform: 'translate(6px, 64px)' },
        },
      }}
    >
      {holiday &&
        FLAKES.map(({ left, delay, size }) => (
          <Box
            key={left}
            sx={{
              position: 'absolute',
              top: 0,
              left: `${left}%`,
              width: size,
              height: size,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, #fff 0 45%, rgba(255, 255, 255, 0) 72%)',
              animation: `runFinishFlake 1.3s cubic-bezier(.3,.2,.5,1) ${delay}ms both`,
            }}
          />
        ))}
    </Box>
  )
}

const seconds = (start: number) =>
  Math.round((performance.now() - start) / 1000)

/** Seconds since `startTime`, written into the span every quarter second (no re-render) */
export function Elapsed({
  startTime,
  format,
}: {
  startTime: number
  format: (seconds: number) => string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const latestFormat = useRef(format)
  latestFormat.current = format
  useEffect(() => {
    const timer = setInterval(() => {
      if (ref.current)
        ref.current.textContent = latestFormat.current(seconds(startTime))
    }, 250)
    return () => clearInterval(timer)
  }, [startTime])
  return <span ref={ref}>{format(seconds(startTime))}</span>
}

/**
 * The run's progress along the foot of its bar: `value` (0 to 1) eased in on every frame towards
 * the latest figure, a light running along what is done; without a value, a light sweeping across
 */
export function ProgressBeam({
  value,
  color = giTokens.parchment,
}: {
  value?: number
  color?: string
}) {
  const bar = useRef<HTMLDivElement>(null)
  const target = useRef(value ?? 0)
  const current = useRef(value ?? 0)
  const frame = useRef(0)
  target.current = Math.max(0, Math.min(1, value ?? 0))
  const determinate = value !== undefined
  useEffect(() => {
    if (!determinate) return undefined
    const paint = () => {
      const el = bar.current
      if (el) el.style.transform = `scaleX(${current.current})`
    }
    if (prefersReducedMotion()) {
      current.current = target.current
      paint()
      return undefined
    }
    const tick = () => {
      const gap = target.current - current.current
      current.current =
        Math.abs(gap) < 0.0005 ? target.current : current.current + gap * 0.12
      paint()
      frame.current =
        current.current === target.current ? 0 : requestAnimationFrame(tick)
    }
    if (!frame.current) frame.current = requestAnimationFrame(tick)
    return undefined
  })
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 2,
        overflow: 'hidden',
        bgcolor: alpha(color, 0.08),
        pointerEvents: 'none',
      }}
    >
      {determinate ? (
        <Box
          ref={bar}
          style={{ transform: `scaleX(${current.current})` }}
          sx={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            transformOrigin: 'left',
            bgcolor: alpha(color, 0.85),
            boxShadow: `0 0 10px ${alpha(color, 0.6)}`,
            transition: 'background-color .4s',
            // the light running along what is done
            '&::after': {
              content: '""',
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: '30%',
              background: `linear-gradient(90deg, transparent, ${alpha('#fff', 0.85)}, transparent)`,
              animation: 'motionComet 1.8s cubic-bezier(.4,0,.2,1) infinite',
            },
            '@keyframes motionComet': {
              from: { transform: 'translateX(-100%)' },
              to: { transform: 'translateX(340%)' },
            },
            [reducedMotion]: { '&::after': { display: 'none' } },
          }}
        />
      ) : (
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: '38%',
            background: `linear-gradient(90deg, transparent, ${alpha(color, 0.9)}, transparent)`,
            boxShadow: `0 0 10px ${alpha(color, 0.5)}`,
            animation: 'motionSweep 1.5s cubic-bezier(.45,.05,.35,1) infinite',
            '@keyframes motionSweep': {
              from: { transform: 'translateX(-100%)' },
              to: { transform: 'translateX(270%)' },
            },
            [reducedMotion]: {
              animation: 'none',
              width: '100%',
              opacity: 0.4,
            },
          }}
        />
      )}
    </Box>
  )
}

/** A check that draws itself (saved, equipped, copied) */
export function DrawnCheck({
  size = 16,
  color = giTokens.signal,
}: {
  size?: number
  color?: string
}) {
  return (
    <Box
      component="svg"
      viewBox="0 0 24 24"
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        '& circle': {
          transformOrigin: 'center',
          animation: `motionCheckRing .34s ${ease.spring} both`,
        },
        '& path': {
          strokeDasharray: 24,
          animation: `motionCheckDraw .32s ${ease.silk} .14s both`,
        },
        '@keyframes motionCheckRing': {
          from: { transform: 'scale(.4)', opacity: 0 },
          to: { transform: 'none', opacity: 1 },
        },
        '@keyframes motionCheckDraw': {
          from: { strokeDashoffset: 24 },
          to: { strokeDashoffset: 0 },
        },
        [reducedMotion]: { '& circle, & path': { animation: 'none' } },
      }}
    >
      <circle cx="12" cy="12" r="10" fill={alpha(color, 0.16)} />
      <path
        d="M7.5 12.5l3 3 6-6.5"
        fill="none"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Box>
  )
}
