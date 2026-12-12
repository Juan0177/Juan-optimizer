import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { EnergyGauge, EnergyItem } from '@genshin-optimizer/engine/energy'
import { SHORT_ENERGY } from '@genshin-optimizer/engine/energy'
import type {
  ParsedRotation,
  SimBuffOwner,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { momentSnapshots } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { EnerRechIcon } from '@genshin-optimizer/gi/svgicons'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded'
import MouseRoundedIcon from '@mui/icons-material/MouseRounded'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import TouchAppRoundedIcon from '@mui/icons-material/TouchAppRounded'
import {
  alpha,
  Box,
  ButtonBase,
  lighten,
  Skeleton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { Theme } from '@mui/material/styles'
import type { ReactNode } from 'react'
import {
  createContext,
  Fragment,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  BurstMarker,
  coarse,
  GroupToggle,
  IdleRegion,
  HEADER as REGION_STRIP,
  Region,
  TapContext,
  TimelineControls,
  touchScreen,
  useDoubleTap,
  useTimelineGroups,
  WaitMarker,
  WaitRegion,
  Waveform,
} from './ArrangementLane'
import { HitLabel, hitColor } from './AttackName'
import type { FrameSpan } from './arrangementModel'
import {
  burstActions,
  hitNames,
  idleSpans,
  labelRoom,
  memberShades,
  ZOOM_STEPS,
} from './arrangementModel'
import { AppliedElement, AURA_NAME, AuraChips, auraColor } from './auras'
import type { TeamBuff } from './buffs'
import { describeTimed } from './buffs'
import {
  EffectText,
  itemLabel,
  resonanceElement,
  talentLabel,
} from './buffText'
import { formatDamage } from './format'
import { LaneColorContext, laneColor, useLaneColor } from './laneColors'
import { MemberAvatar } from './MemberAvatar'
import { ease, reducedMotion, workingSx } from './motion'
import {
  reactionColor as fieldReactionColor,
  useReactionName,
  useReactionSeconds,
} from './ReactionsSummary'
import {
  actionName,
  flatActions,
  openerActions,
  seconds,
} from './RotationTiming'
import { reactionEvents } from './reactionEvents'
import {
  elementColor,
  glyphSx,
  ReactionTag,
  reactionColor,
  reactionName,
} from './reactions'
import { stepText } from './simText'
import type {
  AuraKey,
  EnergyArrival,
  MeasuredPlay,
  MeasuredPoint,
  MomentEffects,
  TimelineTrack,
} from './timelineModel'
import {
  appliedElement,
  auraLanes,
  aurasAt,
  coveredRotations,
  damagingHits,
  groupArrivals,
  hitReaction,
  measuredPlay,
  measuredRange,
  momentBuffKey,
  onFieldAt,
  reactionElements,
  stretchDamage,
  timelineTracks,
  trackTextAt,
  trackValueAt,
} from './timelineModel'
import { focusSx, numSx, quickSx, tokens } from './ui'
import type { TimelineEnergy } from './useEnergyTimeline'

export { laneColor }

const FPS = 60
/** Ruler steps, seconds: the first giving at most ten marks */
const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60]
/** Pixels per second at the narrowest (the strip scrolls sideways beyond it) */
const MIN_PX_PER_SECOND = 22
/** The chart's measures: compact in the writer, roomy in the detailed window */
interface Sizes {
  lane: number
  track: number
  names: number
  /** A lane's name, and a row's label and value (px) */
  name: number
  label: number
}
const COMPACT: Sizes = {
  lane: 52,
  track: 20,
  names: 168,
  name: 13,
  label: 11.5,
}
/** The compact chart on a phone: avatars only, so the chart has the width */
const PHONE: Sizes = { ...COMPACT, lane: 48, names: 46 }
/** The detailed window on a phone held upright: avatars only too, rows a little roomier */
const PHONE_DETAIL: Sizes = {
  lane: 56,
  track: 22,
  names: 46,
  name: 13,
  label: 11.5,
}
/** A names column of avatars only: each row's name goes on a line of its own above it */
const narrowNames = (size: Sizes) => size.names < 80
const ROOMY: Sizes = {
  lane: 62,
  track: 26,
  names: 300,
  name: 14.5,
  label: 12.5,
}
/** The detailed window on a short screen (a phone in landscape): the chart over the room it has */
const SHORT: Sizes = {
  lane: 46,
  track: 18,
  names: 150,
  name: 12.5,
  label: 11,
}
/** A screen too short for the roomy measures (a phone in landscape) */
export const SHORT_SCREEN = '(max-height: 520px)'
const SizeContext = createContext<Sizes>(COMPACT)

/** The chart's measures and how it colours each member, for everything drawn under it */
function TimelineContext({
  size,
  colorOf,
  tap,
  children,
}: {
  size: Sizes
  colorOf: (theme: Theme, characterKey: CharacterKey) => string
  tap?: ReturnType<typeof useDoubleTap>
  children: ReactNode
}) {
  return (
    <SizeContext.Provider value={size}>
      <LaneColorContext.Provider value={colorOf}>
        <TapContext.Provider value={tap}>{children}</TapContext.Provider>
      </LaneColorContext.Provider>
    </SizeContext.Provider>
  )
}

type SimAction = SimulationResult['actions'][number]

/** The row of Bursts and waits, over the ruler */
const MARKER_ROW = 34

/* ---------- the moment under the pointer ---------- */

/** The moment pointed at: its frame, and the member whose lane the pointer is on */
interface Moment {
  frame: number
  lane?: CharacterKey
}
/** Holds the pointed moment outside React: only what shows it re-renders as the pointer moves */
function createMomentStore() {
  let moment: Moment | undefined
  const subscribers = new Set<() => void>()
  return {
    get: () => moment,
    set(next: Moment | undefined) {
      if (next?.frame === moment?.frame && next?.lane === moment?.lane) return
      moment = next
      for (const s of subscribers) s()
    },
    subscribe(callback: () => void) {
      subscribers.add(callback)
      return () => {
        subscribers.delete(callback)
      }
    },
  }
}
type MomentStore = ReturnType<typeof createMomentStore>
const useMoment = (store: MomentStore) =>
  useSyncExternalStore(store.subscribe, store.get)

/* ---------- a stretch dragged across ---------- */

/** A stretch of the timeline dragged across (frames, `from` before `to`) */
interface Stretch {
  from: number
  to: number
  /** still being dragged */
  live?: boolean
  /** an edge caught on a rotation's line (where it starts, or the strip's end) */
  fromSnap?: boolean
  toSnap?: boolean
}
/** Where a rotation starts, with several shown: the opener's (played before them) or a numbered one */
interface RotationMark {
  t: number
  label: 'opener' | number
  counted: boolean
}
/** The counted play as the strip measures it (`measuredPlay`), with each moment's point in it */
interface MeasuredStrip {
  play: MeasuredPlay
  fold: boolean
  pointAt: (frame: number) => MeasuredPoint | undefined
}
/** A stretch's edge: its frame, and whether it caught on a rotation's line */
interface StretchEdge {
  frame: number
  snap: boolean
}
/** Holds the stretch outside React, as the pointed moment is held */
function createStretchStore() {
  let stretch: Stretch | undefined
  const subscribers = new Set<() => void>()
  return {
    get: () => stretch,
    set(next: Stretch | undefined) {
      if (
        next?.from === stretch?.from &&
        next?.to === stretch?.to &&
        next?.live === stretch?.live &&
        next?.fromSnap === stretch?.fromSnap &&
        next?.toSnap === stretch?.toSnap
      )
        return
      stretch = next
      for (const s of subscribers) s()
    },
    subscribe(callback: () => void) {
      subscribers.add(callback)
      return () => {
        subscribers.delete(callback)
      }
    },
  }
}
type StretchStore = ReturnType<typeof createStretchStore>
const useStretch = (store: StretchStore) =>
  useSyncExternalStore(store.subscribe, store.get)
/** Moved this far (px) with the button held, a press is a drag across */
const DRAG_PX = 4
/** A touch held still this long (ms), then dragged, drags a stretch across */
const HOLD_MS = 350
/** A drag over less than this (frames) measures nothing */
const MIN_STRETCH = 6
/** Where a pointer is through a strip `width` px wide: its first and last pixels are its ends */
const edgeOf = (x: number, width: number) =>
  x <= 1.5 / width ? 0 : x >= 1 - 1.5 / width ? 1 : x
/** A stretch's edge this close (px; a finger: wider) to a rotation's line catches on it */
const SNAP_PX = 10
const SNAP_PX_TOUCH = 16

/** A moment as the simulation has it: who is on the field, each timed buff's state or that it is off */
export interface TimelineMoment {
  frame: number
  onField: CharacterKey | undefined
  states: { owner: SimBuffOwner; path: string[]; value: string }[]
  excluded: { owner: SimBuffOwner; path: string[] }[]
  /** The buffs on all rotation (not timed): only what they give is read */
  always?: { owner: SimBuffOwner; path: string[]; value: string }[]
  /**
   * The owners' snapshots each member takes then (`momentSnapshots`): their stats and what a
   * snapshotted buff gives are read as a hit then takes them
   */
  snapshots?: Partial<
    Record<CharacterKey, NonNullable<TeamOptAttack['statSnapshots']>>
  >
}

/** What is pinned: a moment, and the hit picked there (if one is near) */
export interface TimelinePin {
  frame: number
  hit?: SimHit
  /** The lane it was set on (its member's Energy stands out beside the time) */
  lane?: CharacterKey
}

/**
 * The rotation as it plays: one lane per member, each action a block as long as its frames (in the
 * member's element colour), each swap a neutral block on the incoming member's lane, every hit a
 * mark under it (as tall as its damage, when there are figures), on a seconds ruler. Pointing at
 * a moment reads it out (who is on the field, the enemy's auras, stacks, the hit there); a click
 * pins it. The detailed view adds the enemy's auras, every resource, stack and buff the
 * simulation follows, and the damage as it adds up. A block opens its step's timing. Memoized: the
 * writer re-renders on every key typed, the timeline only once the rotation is played again.
 */
export const RotationTimeline = memo(function RotationTimeline({
  members,
  rotation,
  sim,
  edited,
  selected,
  onSelect,
  teamData,
  buffs,
  damage,
  measure,
  stats,
  onMoment,
  effects,
  detail = false,
  onOpenDetail,
  onAction,
  onHit,
  control,
  countedFrom,
  energy,
  energyToggle,
}: {
  /**
   * Each member's Energy (the timed ER calculator's): under each lane its gauge, the particles
   * reaching it and its Energy at each Burst; the Bursts' waits for it among the lanes' waits
   */
  energy?: TimelineEnergy
  /** Energy shown or not (`useEnergyShown`): a toggle beside the controls, while it can be shown */
  energyToggle?: {
    on: boolean
    onChange: (on: boolean) => void
    /** Why the ER calculator takes the rotation average, so there is no timed Energy to show */
    untimed?: string
  }
  /** Beside the detailed view's button: what the timeline shows (the writer's rotations) */
  control?: ReactNode
  /** With several rotations shown: the first counted one (its index), each after it counted too */
  countedFrom?: number
  /**
   * The detailed view (its own large window): the enemy's auras, every stack, resource and timed
   * buff, the damage as it adds up, and beside the chart every member at the moment shown
   */
  detail?: boolean
  /** Opens the detailed view (the simple one's button) */
  onOpenDetail?: () => void
  /** A bar double-clicked: its member and its frames (the attack window for it, under KQM's results) */
  onAction?: (action: {
    characterKey: CharacterKey
    start: number
    frames: number
    /** The action as written (E, tE, N4, CA, Q…) */
    text: string
  }) => void
  /** A hit double-clicked (an off-field member's too): its attack window */
  onHit?: (hit: SimHit) => void
  members: CharacterKey[]
  rotation: ParsedRotation
  sim: SimulationResult
  /** The steps with a timing edit (their action positions) */
  edited: ReadonlySet<number>
  selected?: number
  onSelect: (index: number) => void
  /** The team's data: the names of what the tracks follow */
  teamData?: TeamData
  /**
   * The team's buffs that are on (the members' own settings): the weapon and artifact set effects
   * among them that the simulation does not time are listed as on for the whole rotation
   */
  buffs?: TeamBuff[]
  /** A hit's damage (absent: no figures are shown) */
  damage?: (hit: SimHit) => number | undefined
  /**
   * The play the result counts (every sample of it, its hits' damage): what the readout's DPS
   * figures measure, so they are the result's (absent: the hits shown)
   */
  measure?: {
    sim: SimulationResult
    damage: (hit: SimHit) => number | undefined
  }
  /** The members' stats at the moment last given to `onMoment` (absent: none are shown) */
  stats?: Partial<Record<CharacterKey, MomentStat[]>>
  /** The moment the panel shows, with the buff states up and off then (undefined: none) */
  onMoment?: (moment: TimelineMoment | undefined) => void
  /** What each buff up at the moment last given to `onMoment` gives (absent: only their names) */
  effects?: MomentEffects
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const short = useMediaQuery(SHORT_SCREEN)
  const phone = useMediaQuery('(max-width: 599.95px)')
  const size = phone
    ? detail
      ? PHONE_DETAIL
      : PHONE
    : detail
      ? short
        ? SHORT
        : ROOMY
      : COMPACT
  const narrow = narrowNames(size)
  const [touch] = useState(touchScreen)
  const theme = useTheme()
  const rows = useRowsEnergy(energy, !!energyToggle?.on)
  const nameColumn = size.names
  const groups = useTimelineGroups()
  const laneHeight = size.lane
  const start = sim.start
  const length = Math.max(1, sim.frames)
  const flat = useMemo(() => flatActions(rotation), [rotation])
  const opener = useMemo(() => openerActions(rotation), [rotation])
  const totalSeconds = length / FPS
  // with several rotations shown: where each starts (the opener played before them, its own)
  const rotationMarks = useMemo((): RotationMark[] => {
    const starts = sim.rotationStarts ?? []
    if (starts.length < 2) return []
    return [
      ...(opener.length && starts[0] > start
        ? [{ t: start, label: 'opener' as const, counted: false }]
        : []),
      ...starts.map((t, i) => ({
        t,
        label: i + 1,
        counted: countedFrom !== undefined && i >= countedFrom,
      })),
    ]
  }, [sim, start, opener, countedFrom])
  const rotationRoom = labelRoom(
    rotationMarks.map((m) => m.t),
    { start, end: start + length }
  )
  // the time spent waiting for an action (or a swap) to be ready: on its member's lane
  const stalls = useMemo(() => {
    const byMember = new Map<
      CharacterKey,
      { t: number; frames: number; action?: string; energy?: boolean }[]
    >()
    for (const w of sim.stallSpans ?? []) {
      if (w.frames < 6 || w.t < start || w.t >= start + length) continue
      // (`<member> <action>`, or `swap <member>`)
      const [first, ...rest] = w.label.split(' ')
      const swap = first === 'swap'
      const characterKey = (swap ? rest[0] : first) as CharacterKey
      byMember.set(characterKey, [
        ...(byMember.get(characterKey) ?? []),
        {
          t: w.t,
          frames: w.frames,
          action: swap ? undefined : rest.join(' '),
          energy: w.energy,
        },
      ])
    }
    return byMember
  }, [sim, start, length])
  // (an energy wait's member under the ER its counted rotations need: its build ER and that need)
  const energyWaitRows = (characterKey: CharacterKey) => {
    const need = energy && erShort(energy, characterKey)
    return energy && need !== undefined
      ? [
          {
            key: 'er',
            label: t('teamOpt.timeline.buildEr', 'Build ER'),
            value: `${erFigure(energy.er[characterKey])}%`,
            color: 'error.main',
          },
          {
            key: 'need',
            label: t('teamOpt.timeline.erNeeded', 'Needs'),
            value: `${need}%`,
          },
        ]
      : undefined
  }
  const stallTip = (
    characterKey: CharacterKey,
    w: { frames: number; action?: string; energy?: boolean }
  ) =>
    w.energy ? (
      <TipCard
        title={t('teamOpt.timeline.energyWait', {
          defaultValue: 'Waits {{seconds}} s for Energy',
          seconds: seconds(w.frames),
        })}
        rows={energyWaitRows(characterKey)}
        note={t('teamOpt.timeline.energyWaitNote', {
          defaultValue: '{{action}} needs a full gauge',
          action: w.action,
        })}
      />
    ) : (
      <Box sx={{ fontVariantNumeric: 'tabular-nums' }}>
        <Box sx={{ fontWeight: 700 }}>
          {w.action
            ? t('teamOpt.timeline.waitsFor', {
                defaultValue: 'Waits {{seconds}} s for {{action}}',
                seconds: seconds(w.frames),
                action: w.action,
              })
            : t('teamOpt.timeline.waitsSwap', {
                defaultValue: 'Waits {{seconds}} s to swap in',
                seconds: seconds(w.frames),
              })}
        </Box>
        <Box sx={{ color: 'text.secondary' }}>
          {t(
            'teamOpt.timeline.waitsWhy',
            'Not ready again yet: the team stands idle.'
          )}
        </Box>
      </Box>
    )
  const pct = (frame: number) =>
    `${Math.min(100, Math.max(0, ((frame - start) / length) * 100))}%`
  const span = (from: number, to: number) =>
    `max(2px, ${((Math.min(to, start + length) - Math.max(from, start)) / length) * 100}%)`
  const blocks = useMemo(() => {
    type Block = SimAction & { wait?: boolean; parts?: Block[] }
    const byMember = new Map<CharacterKey, Block[]>()
    for (const a of sim.actions)
      byMember.set(a.characterKey, [...(byMember.get(a.characterKey) ?? []), a])
    for (const w of sim.waits ?? [])
      byMember.set(w.characterKey, [
        ...(byMember.get(w.characterKey) ?? []),
        { ...w, wait: true },
      ])
    // an action and the waits its member then spends in its state (Mizuki's Skill and her
    // Dreamdrifter W and OUT): one block, not slivers too thin to point at
    for (const [ck, list] of byMember) {
      const out: Block[] = []
      for (const b of [...list].sort((x, y) => x.start - y.start)) {
        const prev = out.at(-1)
        const head = prev?.parts?.[0] ?? prev
        if (
          prev &&
          head &&
          !head.wait &&
          b.wait &&
          (b.during || b.outOfRange) &&
          b.start <= prev.start + prev.frames + 2
        ) {
          const parts = prev.parts ?? [prev]
          out[out.length - 1] = {
            ...head,
            frames: b.start + b.frames - head.start,
            parts: [...parts, b],
          }
        } else out.push(b)
      }
      byMember.set(ck, out)
    }
    return byMember
  }, [sim])
  const swaps = useMemo(() => {
    const byMember = new Map<
      CharacterKey,
      NonNullable<SimulationResult['swaps']>
    >()
    for (const w of sim.swaps ?? [])
      byMember.set(w.to, [...(byMember.get(w.to) ?? []), w])
    return byMember
  }, [sim])
  // the hits, with their damage: per member one mark a frame, as its biggest hit there (the one
  // the readout names)
  const hits = useMemo(() => damagingHits(sim), [sim])
  // juanlab: the reactions the on-field member triggers (a row of their own)
  const fieldReactions = useMemo(
    () => reactionEvents(sim, { onFieldOnly: true }),
    [sim]
  )
  const fieldReactionName = useReactionName()
  const reactionSeconds = useReactionSeconds(sim.start)
  const { byMember, hues, diamonds, top, total, cumulative } = useMemo(() => {
    const byMember = new Map<CharacterKey, Map<number, number>>()
    // (a frame's mark in its biggest hit's colour, as the hit's name has it: its element's, its
    // Stellar or Lunar reaction's, or the reaction it amplified; faded when its attacker's element
    // reacts elsewhere but this hit didn't)
    const hues = new Map<
      CharacterKey,
      Map<
        number,
        {
          hue: string
          d: number
          reaction?: string
          halves?: [string, string]
          faded?: boolean
        }
      >
    >()
    // (a reaction's own damage: its glyph under whoever set it off, not a mark of its own)
    const diamonds = new Map<
      CharacterKey,
      { t: number; color: string; reaction: string; halves: [string, string] }[]
    >()
    // (an attack that reacts in some hits: its others are faded, as the summary counts them)
    const reacting = new Set(
      hits.filter((h) => h.reaction).map((h) => `${h.characterKey}|${h.label}`)
    )
    const colors = new Map<string, string>()
    const colorOf = (h: SimHit) => {
      const key = `${h.characterKey}:${h.path.join('.')}:${h.element}:${h.tag}`
      let color = colors.get(key)
      if (color === undefined) {
        color =
          hitColor(theme, teamData?.[h.characterKey]?.target, h) ??
          theme.palette.text.secondary
        colors.set(key, color)
      }
      return color
    }
    let top = 0
    let total = 0
    const cumulative: { t: number; total: number }[] = []
    for (const h of hits) {
      const d = damage?.(h) ?? 0
      const frames = byMember.get(h.characterKey) ?? new Map<number, number>()
      frames.set(h.t, Math.max(frames.get(h.t) ?? 0, d))
      byMember.set(h.characterKey, frames)
      top = Math.max(top, d)
      total += d
      cumulative.push({ t: h.t, total })
      const reaction = hitReaction(h)
      const reactionHue = reaction && reactionColor(theme.palette, reaction)
      const halves =
        reaction &&
        (reactionElements(h, reaction).map((e) =>
          elementColor(theme.palette, e)
        ) as [string, string])
      if (reaction?.own && reactionHue && halves) {
        const own = diamonds.get(h.characterKey) ?? []
        // (one mark a frame for a reaction: two of it at once read as one)
        if (!own.some((d) => d.t === h.t && d.reaction === reaction.key))
          own.push({
            t: h.t,
            color: reactionHue,
            reaction: reaction.key,
            halves,
          })
        diamonds.set(h.characterKey, own)
        continue
      }
      const kinds = hues.get(h.characterKey) ?? new Map()
      const biggest = kinds.get(h.t)
      if (!biggest || d > biggest.d)
        kinds.set(h.t, {
          hue: reactionHue ?? colorOf(h),
          d,
          reaction: reaction?.key,
          // (an amplified hit's glyph, in place of its element's bead)
          halves: reaction && !reaction.own ? halves : undefined,
          faded: !reaction && reacting.has(`${h.characterKey}|${h.label}`),
        })
      hues.set(h.characterKey, kinds)
    }
    return { byMember, hues, diamonds, top, total, cumulative }
  }, [hits, damage, theme, teamData])
  // the reactions as glyphs for the detailed view: the elements that met, ringed in the reaction's
  // colour, stacked where they would overlap
  const glyphs = useMemo(() => {
    const ends = [
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]
    const gap = Math.max(1, length * 0.006)
    const seen = new Set<string>()
    return hits.flatMap((h) => {
      const reaction = hitReaction(h)
      if (!reaction) return []
      const color = reactionColor(theme.palette, reaction)
      if (!color) return []
      const halves = reactionElements(h, reaction).map((e) =>
        elementColor(theme.palette, e)
      )
      if (seen.has(`${h.t}${reaction.key}`)) return []
      seen.add(`${h.t}${reaction.key}`)
      let row = ends.findIndex((end) => h.t - end >= gap)
      if (row < 0) row = ends.indexOf(Math.min(...ends))
      ends[row] = h.t
      return [{ t: h.t, key: reaction.key, color, halves, row }]
    })
  }, [hits, length, theme])
  const figures = !!damage && total > 0
  // where each moment of the strip is in the counted play: its rotation shown there (a single
  // rotation shown of several counted: every one, folded), else before them (a warm-up shown)
  const measured = useMemo((): MeasuredStrip | undefined => {
    if (!measure) return undefined
    const play = measuredPlay(measure.sim, measure.damage)
    const starts = sim.rotationStarts?.length ? sim.rotationStarts : [start]
    const fold = starts.length === 1 && play.rotations > 1
    const offset = fold ? 0 : starts.length - play.rotations
    if (!play.rotations || offset < 0) return undefined
    const end = start + length
    return {
      play,
      fold,
      pointAt: (frame) => {
        let i = starts.length - 1
        while (i > 0 && frame < starts[i]) i--
        const span = Math.max(1, (starts[i + 1] ?? end) - starts[i])
        const through = Math.min(1, Math.max(0, (frame - starts[i]) / span))
        return i < offset ? undefined : { rotation: i - offset, through }
      },
    }
  }, [measure, sim, start, length])
  // the frames a member's hits applied an element at, in its colour
  const applied = useMemo(() => {
    const byMember = new Map<CharacterKey, Map<number, string>>()
    for (const a of sim.applications ?? []) {
      const frames = byMember.get(a.characterKey) ?? new Map<number, string>()
      frames.set(a.t, auraColor(theme, a.element as AuraKey))
      byMember.set(a.characterKey, frames)
    }
    return byMember
  }, [sim, theme])
  // the lanes' regions: a member's hit marks in a stretch (faint off the field), and its hits
  // outside its blocks
  const marksIn = (
    characterKey: CharacterKey,
    from: number,
    to: number,
    faint = false
  ) => {
    const fade = (color: string | undefined) =>
      color && faint ? alpha(color, 0.6) : color
    const tone = (mark: { faded?: boolean }, color: string) =>
      mark.faded ? alpha(color, faint ? 0.3 : 0.42) : fade(color)
    return [...(hues.get(characterKey) ?? [])]
      .filter(([frame]) => frame >= from && frame < to)
      .map(([frame, mark]) => {
        // (the element it applied; ringed in the reaction's colour when that application reacted)
        const bead = applied.get(characterKey)?.get(frame)
        return [
          frame,
          mark.d,
          bead && tone(mark, bead),
          tone(mark, mark.hue),
          mark.halves && bead ? tone(mark, mark.hue) : undefined,
        ] as const
      })
  }
  const glyphsIn = (
    characterKey: CharacterKey,
    from: number,
    to: number,
    faint = false
  ) =>
    (diamonds.get(characterKey) ?? [])
      .filter((d) => d.t >= from && d.t < to)
      .map((d) => ({
        frame: d.t,
        key: d.reaction,
        color: d.color,
        opacity: faint ? 0.75 : 1,
      }))
  const idle = useMemo(() => {
    const out = new Map<CharacterKey, (FrameSpan & { names: string[] })[]>()
    for (const characterKey of members) {
      // (its waits are regions of their own: an idle stretch stops at them)
      const own = [
        ...(blocks.get(characterKey) ?? []).map((b) => ({
          start: b.start,
          end: b.start + b.frames,
        })),
        ...(stalls.get(characterKey) ?? []).map((w) => ({
          start: w.t,
          end: w.t + w.frames,
        })),
      ]
      const memberHits = hits.filter((h) => h.characterKey === characterKey)
      out.set(
        characterKey,
        idleSpans(own, [...new Set(memberHits.map((h) => h.t))], {
          start,
          end: start + length,
        }).map((gap) => ({
          ...gap,
          names: hitNames(
            memberHits.filter((h) => h.t >= gap.start && h.t < gap.end),
            damage
          ),
        }))
      )
    }
    return out
  }, [members, blocks, stalls, hits, damage, start, length])
  // the markers over the ruler: each Burst, and each wait (for an action, Energy or a swap)
  const bursts = useMemo(
    () =>
      burstActions(sim).filter(
        (a) => a.start >= start && a.start < start + length
      ),
    [sim, start, length]
  )
  const waitMarks = useMemo(() => {
    const marks: {
      characterKey: CharacterKey
      t: number
      frames: number
      action?: string
      energy?: boolean
    }[] = []
    for (const [characterKey, list] of stalls)
      for (const w of list) marks.push({ characterKey, ...w })
    for (const w of sim.swaps ?? []) {
      const t = w.start - w.cooldown
      if (
        w.cooldown >= 6 &&
        t >= start &&
        !marks.some((m) => m.characterKey === w.to && Math.abs(m.t - t) < 2)
      )
        marks.push({ characterKey: w.to, t, frames: w.cooldown })
    }
    return marks.sort((a, b) => a.t - b.t)
  }, [stalls, sim, start])
  const view = { start, end: start + length }
  const burstRoom = labelRoom(
    bursts.map((b) => b.start),
    view
  )
  const waitRoom = labelRoom(
    waitMarks.map((w) => w.t),
    view
  )
  const tracks = useMemo(() => {
    const timed = timelineTracks(sim)
    const known = new Set(timed.map((x) => x.key))
    // weapon and set effects that are simply on (not timed by the simulation): the whole rotation
    const constant = (buffs ?? []).flatMap((b): TimelineTrack[] => {
      const key = `${b.ref.owner}|${b.ref.path.join('.')}`
      if (
        b.inactive ||
        !b.value ||
        b.ref.owner === 'team' ||
        known.has(key) ||
        (allCharacterKeys as readonly string[]).includes(b.ref.path[0])
      )
        return []
      return [
        {
          key,
          owner: b.ref.owner,
          path: [...b.ref.path],
          kind: 'ribbon',
          group: 'gear',
          constant: true,
          max: 1,
          segments: [
            { start: sim.start, end: sim.start + sim.frames, value: b.value },
          ],
        },
      ]
    })
    // (a buff that is up from the first frame to the last is on all rotation, like those)
    for (const track of timed) {
      const [only] = track.segments
      if (
        track.kind === 'ribbon' &&
        track.segments.length === 1 &&
        only.start <= sim.start + 2 &&
        only.end >= sim.start + sim.frames - 2
      )
        track.constant = true
    }
    // (what the sheets do not list is the simulation's own bookkeeping: not shown)
    return [...timed, ...constant].filter(
      (track) => !trackInfo(track, teamData).internal
    )
  }, [sim, buffs, teamData])
  const auras = useMemo(() => auraLanes(sim), [sim])
  const teamTracks = tracks.filter((x) => x.group === 'team')
  const memberTracks = (characterKey: CharacterKey) =>
    tracks
      .filter((x) => x.owner === characterKey)
      .sort((a, b) => Number(a.group === 'gear') - Number(b.group === 'gear'))

  // ---- the pointed and the pinned moment ----
  const store = useMemo(createMomentStore, [])
  const stretchStore = useMemo(createStretchStore, [])
  const plotRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  // whether the strip goes on past either side of its box (it scrolls sideways)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const measureEdges = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    // (where the view starts on the strip, past the edge's fade: the regions' names follow it)
    const area = areaRef.current
    const plot = plotRef.current
    if (area && plot) {
      area.style.setProperty(
        '--view-left',
        `${el.scrollLeft > 2 ? el.scrollLeft + 10 : 0}px`
      )
      area.style.setProperty('--plot-w', `${plot.offsetWidth}px`)
    }
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setEdges((e) =>
      e.left === left && e.right === right ? e : { left, right }
    )
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    measureEdges()
    const observer = new ResizeObserver(measureEdges)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [measureEdges])
  // where the playhead rests: put there with a click, the arrow keys or the end of a playback
  const [pin, setPin] = useState<TimelinePin>()
  const tap = useDoubleTap()
  // (another rotation: its moments are others)
  const shownSim = useRef(sim)
  useEffect(() => {
    if (shownSim.current === sim) return
    shownSim.current = sim
    setPin(undefined)
    store.set(undefined)
    stretchStore.set(undefined)
  }, [sim, store, stretchStore])
  /** The hit at a moment: the nearest within a few pixels, on the pointed member's lane first */
  const hitAt = useCallback(
    (moment: Moment) => {
      // (the strip's very end is its end, not the hit just before it)
      if (moment.frame >= start + length) return undefined
      const width = plotRef.current?.getBoundingClientRect().width ?? 800
      // (a mark is 2 px wide: a click a little beside it still finds it)
      const reach = Math.max(2, (8 / width) * length)
      let found: SimHit | undefined
      let best = Number.POSITIVE_INFINITY
      for (const h of hits) {
        const away = Math.abs(h.t - moment.frame)
        if (away > reach) continue
        // (another member's hit counts as further away than any on the lane)
        const score =
          away +
          (moment.lane && h.characterKey !== moment.lane ? reach : 0) -
          (damage?.(h) ?? 0) * 1e-12
        if (score < best) {
          best = score
          found = h
        }
      }
      return found
    },
    [hits, start, length, damage]
  )
  const momentOf = (e: { clientX: number; target: EventTarget }) => {
    const rect = plotRef.current?.getBoundingClientRect()
    if (!rect?.width) return undefined
    const x = (e.clientX - rect.left) / rect.width
    if (x < 0 || x > 1) return undefined
    const lane = (e.target as HTMLElement).closest?.(
      '[data-lane]'
    ) as HTMLElement | null
    return {
      frame: Math.round(start + edgeOf(x, rect.width) * length),
      lane: (lane?.dataset['lane'] as CharacterKey | undefined) || undefined,
    }
  }
  // ---- a stretch dragged across: its damage per second (as a stock chart measures a range) ----
  const drag = useRef<{
    id: number
    x: number
    anchor: StretchEdge
    on: boolean
  }>()
  // (the click a drag ends with is no click: it neither moves the playhead nor clears the stretch)
  const dragged = useRef(false)
  // (with several rotations shown, an edge catches on the line where one starts, or the strip's
  // end: a whole rotation is easy to take)
  const snapLines = useMemo(
    () =>
      rotationMarks.length
        ? [...rotationMarks.map((m) => m.t), start + length]
        : [],
    [rotationMarks, start, length]
  )
  /** The edge at a pointer: on a rotation's line when that close to it (unless `free`) */
  const edgeAt = useCallback(
    (clientX: number, { touch = false, free = false } = {}): StretchEdge => {
      const rect = plotRef.current?.getBoundingClientRect()
      if (!rect?.width) return { frame: start, snap: false }
      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      const frame = Math.round(start + edgeOf(x, rect.width) * length)
      if (free) return { frame, snap: false }
      const reach = ((touch ? SNAP_PX_TOUCH : SNAP_PX) / rect.width) * length
      let line: number | undefined
      for (const t of snapLines)
        if (
          Math.abs(t - frame) <= reach &&
          (line === undefined || Math.abs(t - frame) < Math.abs(line - frame))
        )
          line = t
      return line === undefined
        ? { frame, snap: false }
        : { frame: line, snap: true }
    },
    [start, length, snapLines]
  )
  const stretchTo = useCallback(
    (a: StretchEdge, b: StretchEdge) => {
      const [from, to] = a.frame <= b.frame ? [a, b] : [b, a]
      stretchStore.set({
        from: from.frame,
        to: to.frame,
        live: true,
        fromSnap: from.snap,
        toSnap: to.snap,
      })
    },
    [stretchStore]
  )
  /** The drag let go: the stretch stays, unless it is too short to measure */
  const settleStretch = useCallback(() => {
    const s = stretchStore.get()
    if (!s?.live) return
    stretchStore.set(
      s.to - s.from >= MIN_STRETCH ? { ...s, live: undefined } : undefined
    )
  }, [stretchStore])
  const onPointerDown = (e: React.PointerEvent) => {
    tap.onPointerDown(e)
    drag.current = undefined
    dragged.current = false
    // (a touch scrolls the strip: it drags a stretch from a hold, below)
    if (!figures || e.pointerType === 'touch' || e.button !== 0) return
    if (momentOf(e))
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        anchor: edgeAt(e.clientX, { free: e.altKey }),
        on: false,
      }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = undefined
    if (!d?.on || d.id !== e.pointerId) return
    dragged.current = true
    settleStretch()
  }
  const raf = useRef(0)
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (d && d.id === e.pointerId && (e.buttons & 1) === 1) {
      if (!d.on && Math.abs(e.clientX - d.x) >= DRAG_PX) {
        d.on = true
        e.currentTarget.setPointerCapture(e.pointerId)
        if (playingRef.current) setPlaying(false)
      }
      // (Alt held: no catching on the rotations' lines)
      if (d.on) stretchTo(d.anchor, edgeAt(e.clientX, { free: e.altKey }))
    }
    if (playingRef.current) return
    const moment = momentOf(e)
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      store.set(moment)
      // (near a hit's mark: the line snaps onto it and a click picks it)
      const hit = moment && hitAt(moment)
      if (areaRef.current) areaRef.current.style.cursor = hit ? 'pointer' : ''
      const line = lineRef.current
      if (!line) return
      line.style.opacity = moment ? '1' : '0'
      if (moment) line.style.left = pct(hit ? hit.t : moment.frame)
    })
  }
  const onPointerLeave = () => {
    if (playingRef.current) return
    cancelAnimationFrame(raf.current)
    store.set(undefined)
    if (lineRef.current) lineRef.current.style.opacity = '0'
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  // (the pinned moment kept in view: stepped to with the arrow keys, or handed over from the
  // writer's timeline, the strip scrolls to it)
  const pinFrame = pin?.frame
  useEffect(() => {
    const el = scrollRef.current
    const plot = plotRef.current
    if (!el || !plot || pinFrame === undefined) return
    const x = nameColumn + ((pinFrame - start) / length) * plot.offsetWidth
    const left = el.scrollLeft + nameColumn + 24
    const right = el.scrollLeft + el.clientWidth - 24
    if (x >= left && x <= right) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({
      left: Math.max(0, x - nameColumn - (el.clientWidth - nameColumn) / 2),
      behavior: reduce ? 'auto' : 'smooth',
    })
  }, [pinFrame, nameColumn, start, length])
  // (a single click on a hit or block, until a double click has opened one: how to open it)
  const [openHint, setOpenHint] = useState<OpenHintAt>()
  const hintTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(hintTimer.current), [])
  const hintAt = (e: { clientX: number; clientY: number }) => {
    const box = areaRef.current?.getBoundingClientRect()
    if (!box || readOpenLearned() || openHintsShown >= OPEN_HINTS_PER_VISIT)
      return
    const at = {
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      width: box.width,
    }
    clearTimeout(hintTimer.current)
    // (after a double click's time: the second click of one opens instead)
    hintTimer.current = setTimeout(() => {
      openHintsShown += 1
      setOpenHint({ ...at, id: Date.now() })
      hintTimer.current = setTimeout(() => setOpenHint(undefined), OPEN_HINT_MS)
    }, 320)
  }
  const opened = () => {
    learnOpen()
    clearTimeout(hintTimer.current)
    setOpenHint(undefined)
  }
  const placeAt = (moment: Moment | undefined) => {
    if (!moment) return undefined
    const hit = hitAt(moment)
    setPin({ frame: hit?.t ?? moment.frame, hit, lane: moment.lane })
    return hit
  }
  const openAt = (e: { clientX: number; target: EventTarget }) => {
    const moment = momentOf(e)
    const hit = moment && hitAt(moment)
    if (!hit || !onHit) return
    opened()
    onHit(hit)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ') {
      e.preventDefault()
      return togglePlay()
    }
    // (Escape takes the stretch away, then the playhead; the detailed window closes on the next)
    if (e.key === 'Escape' && stretchStore.get()) {
      e.stopPropagation()
      return stretchStore.set(undefined)
    }
    if (e.key === 'Escape' && pin) {
      e.stopPropagation()
      return setPin(undefined)
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const from = pin?.frame ?? start
    // (from hit to hit; with Shift, a tenth of a second)
    const next = e.shiftKey
      ? from + (e.key === 'ArrowRight' ? 6 : -6)
      : e.key === 'ArrowRight'
        ? (hits.find((h) => h.t > from)?.t ?? from)
        : ([...hits].reverse().find((h) => h.t < from)?.t ?? from)
    const frame = Math.min(start + length, Math.max(start, next))
    setPin({ frame, hit: hits.find((h) => h.t === frame) })
  }
  // The moment the panel shows: the pinned one; in the detailed view otherwise the one pointed
  // at, once the pointer rests (and it stays when the pointer leaves)
  const [rested, setRested] = useState<TimelinePin>()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = store.subscribe(() => {
      clearTimeout(timer)
      const moment = store.get()
      if (!moment) return
      timer = setTimeout(() => {
        const hit = hitAt(moment)
        setRested({ frame: hit?.t ?? moment.frame, hit })
      }, 90)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [store, hitAt])
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the simulation changes
  useEffect(() => setRested(undefined), [sim])
  const shown = pin ?? (detail ? (rested ?? { frame: start }) : undefined)
  // what is up then, for whoever works out the members' stats at that moment
  const shownFrame = shown?.frame
  const membersKey = members.join('|')
  // biome-ignore lint/correctness/useExhaustiveDependencies: `membersKey` stands for `members` (a new array each render)
  const shades = useMemo(
    () => memberShades(members, (k) => laneColor(theme, k)),
    [membersKey, theme]
  )
  const colorOf = useCallback(
    (th: Theme, characterKey: CharacterKey) =>
      shades.get(characterKey) ?? laneColor(th, characterKey),
    [shades]
  )
  // ---- zoom (× the width that shows the whole view) and playback ----
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  // (the ruler's marks: at most ten in the width shown, so a zoomed strip keeps its seconds)
  const step =
    RULER_STEPS.find((s) => totalSeconds / zoom / s <= 10) ??
    RULER_STEPS[RULER_STEPS.length - 1]
  const marks = Array.from(
    { length: Math.floor(totalSeconds / step) + 1 },
    (_, i) => i * step
  )
  const anchor = useRef<{ frame: number; x: number } | null>(null)
  const zoomTo = useCallback(
    (next: number, at?: { frame: number; x: number }) => {
      const el = scrollRef.current
      const plot = plotRef.current
      if (el && plot) {
        const visible = el.clientWidth - nameColumn
        const x = at?.x ?? visible / 2
        const frame =
          at?.frame ??
          store.get()?.frame ??
          start + ((el.scrollLeft + x) / Math.max(1, plot.offsetWidth)) * length
        anchor.current = { frame, x }
      }
      setZoom(
        Math.min(
          ZOOM_STEPS[ZOOM_STEPS.length - 1],
          Math.max(ZOOM_STEPS[0], next)
        )
      )
    },
    [nameColumn, store, start, length]
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-anchored when the zoom changes
  useLayoutEffect(() => {
    const el = scrollRef.current
    const plot = plotRef.current
    const at = anchor.current
    if (!el || !plot || !at) return
    anchor.current = null
    el.scrollLeft = ((at.frame - start) / length) * plot.offsetWidth - at.x
  }, [zoom])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    // (⌘ or Ctrl with the wheel, or a pinch: zoom about the pointer)
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      const plot = plotRef.current
      if (!plot) return
      const rect = plot.getBoundingClientRect()
      const frame = start + ((e.clientX - rect.left) / rect.width) * length
      const x = e.clientX - el.getBoundingClientRect().left - nameColumn
      const delta = Math.max(-60, Math.min(60, e.deltaY))
      zoomTo(zoomRef.current * Math.exp(-delta * 0.006), { frame, x })
    }
    // (two fingers on a touch screen: the strip zooms about them, not the page; once a frame)
    let pinch: { distance: number; zoom: number } | undefined
    let latest: TouchList | undefined
    let raf = 0
    const fingers = (touches: TouchList) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      )
    // (one finger held still, then dragged: a stretch, as a mouse drags one; moved at once, it
    // scrolls the strip)
    let hold:
      | {
          timer: ReturnType<typeof setTimeout>
          x: number
          y: number
          anchor?: StretchEdge
          /** the moving edge on a rotation's line: a tick when it catches one */
          snapped?: number
        }
      | undefined
    const letGo = () => {
      if (!hold) return
      clearTimeout(hold.timer)
      if (hold.anchor && stretchStore.get()?.live) stretchStore.set(undefined)
      hold = undefined
    }
    const onTouchStart = (e: TouchEvent) => {
      letGo()
      if (e.touches.length === 2)
        pinch = {
          distance: Math.max(1, fingers(e.touches)),
          zoom: zoomRef.current,
        }
      const touch = e.touches[0]
      const rect = plotRef.current?.getBoundingClientRect()
      if (
        e.touches.length !== 1 ||
        !figures ||
        !rect ||
        touch.clientX < rect.left ||
        touch.clientX > rect.right
      )
        return
      const at = { x: touch.clientX, y: touch.clientY }
      const held: NonNullable<typeof hold> = {
        ...at,
        timer: setTimeout(() => {
          if (hold !== held) return
          held.anchor = edgeAt(at.x, { touch: true })
          stretchTo(held.anchor, held.anchor)
        }, HOLD_MS),
      }
      hold = held
    }
    const onTouchMove = (e: TouchEvent) => {
      if (hold) {
        const touch = e.touches[0]
        if (hold.anchor && e.touches.length === 1) {
          e.preventDefault()
          const edge = edgeAt(touch.clientX, { touch: true })
          if (edge.snap && edge.frame !== hold.snapped) navigator.vibrate?.(8)
          hold.snapped = edge.snap ? edge.frame : undefined
          stretchTo(hold.anchor, edge)
          return
        }
        if (
          e.touches.length !== 1 ||
          Math.hypot(touch.clientX - hold.x, touch.clientY - hold.y) > 8
        )
          letGo()
      }
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      latest = e.touches
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const plot = plotRef.current
        if (!pinch || !latest || !plot) return
        const mid = (latest[0].clientX + latest[1].clientX) / 2
        const rect = plot.getBoundingClientRect()
        const frame = start + ((mid - rect.left) / rect.width) * length
        const x = mid - el.getBoundingClientRect().left - nameColumn
        zoomTo((pinch.zoom * fingers(latest)) / pinch.distance, { frame, x })
      })
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (hold?.anchor) {
        dragged.current = true
        settleStretch()
        clearTimeout(hold.timer)
        hold = undefined
      } else letGo()
      if (e.touches.length < 2) pinch = undefined
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    return () => {
      cancelAnimationFrame(raf)
      if (hold) clearTimeout(hold.timer)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [
    start,
    length,
    nameColumn,
    zoomTo,
    figures,
    edgeAt,
    stretchTo,
    stretchStore,
    settleStretch,
  ])
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  playingRef.current = playing
  const pinRef = useRef(pin)
  pinRef.current = pin
  useEffect(() => {
    if (!playing) return undefined
    let raf = 0
    let last = performance.now()
    const from = pinRef.current?.frame
    let frame = from !== undefined && from < start + length - 2 ? from : start
    const tick = (now: number) => {
      frame += ((now - last) / 1000) * FPS
      last = now
      if (frame >= start + length) {
        setPlaying(false)
        setPin({ frame: start + length - 1 })
        return
      }
      store.set({ frame: Math.round(frame) })
      const line = lineRef.current
      if (line) {
        line.style.opacity = '1'
        line.style.left = `${((frame - start) / length) * 100}%`
      }
      // (the playhead kept in view)
      const el = scrollRef.current
      const plot = plotRef.current
      if (el && plot) {
        const x = ((frame - start) / length) * plot.offsetWidth
        if (
          x < el.scrollLeft ||
          x > el.scrollLeft + el.clientWidth - nameColumn - 48
        )
          el.scrollLeft = x - 48
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, start, length, store, nameColumn, setPin])
  const togglePlay = () => {
    if (!playing) return setPlaying(true)
    const moment = store.get()
    setPlaying(false)
    if (moment) setPin({ frame: moment.frame })
  }
  // (another rotation shown: stop)
  useEffect(() => setPlaying(false), [sim])
  const [viewWidth, setViewWidth] = useState(0)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const observer = new ResizeObserver(() => setViewWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  // (the strip's width changes with the zoom: the regions' names follow the new one)
  useLayoutEffect(() => measureEdges(), [zoom, viewWidth, measureEdges])
  const plotWidth =
    zoom > 1
      ? Math.max(
          viewWidth - nameColumn - 12,
          totalSeconds * MIN_PX_PER_SECOND
        ) * zoom
      : undefined
  const lineTop = MARKER_ROW + 4
  // biome-ignore lint/correctness/useExhaustiveDependencies: `membersKey` stands for `members` (a new array each render)
  useEffect(() => {
    if (!onMoment) return
    if (shownFrame === undefined) return onMoment(undefined)
    // (a kit's resource is no conditional: nothing to work out)
    const timed = tracks.filter((x) => !x.constant && !x.resource)
    const onField = onFieldAt(sim, shownFrame)
    onMoment({
      frame: shownFrame,
      onField,
      ...(onField && {
        snapshots: momentSnapshots(sim, shownFrame, onField, members),
      }),
      states: timed.flatMap((x) => {
        const value = trackValueAt(x, shownFrame)
        return value ? [{ owner: x.owner, path: x.path, value }] : []
      }),
      excluded: timed
        .filter((x) => !trackValueAt(x, shownFrame))
        .map((x) => ({ owner: x.owner, path: x.path })),
      always: tracks.flatMap((x) => {
        const value = x.constant ? trackValueAt(x, shownFrame) : ''
        return value ? [{ owner: x.owner, path: x.path, value }] : []
      }),
    })
  }, [onMoment, shownFrame, tracks, sim, membersKey])

  const glyphRows = Math.max(0, ...glyphs.map((g) => g.row + 1))
  const reactionRow = !!glyphs.length && (
    <Row
      label={t('teamOpt.timeline.reactions', 'Reactions')}
      height={glyphRows * 9 + 10}
      value={<ReactionValue store={store} pin={pin} hits={hits} />}
    >
      {glyphs.map((g) => (
        <Box
          key={`${g.t}${g.key}`}
          sx={{
            ...glyphSx(g.halves[0], g.halves[1] ?? g.halves[0], g.color, 7, 1),
            position: 'absolute',
            top: 5 + g.row * 9,
            left: pct(g.t),
            ml: '-3.5px',
          }}
        />
      ))}
    </Row>
  )
  const auraRow = (
    <Row
      label={t('teamOpt.timeline.enemy', 'Enemy aura')}
      height={auras.length * 7 + 10}
      value={<AuraValue store={store} pin={pin} sim={sim} />}
    >
      {auras.map(({ aura, segments }, i) =>
        segments.map((seg) => (
          <Box
            key={`${aura}${seg.start}`}
            sx={(theme) => ({
              position: 'absolute',
              top: 6 + i * 7,
              height: 5,
              left: pct(seg.start),
              width: span(seg.start, seg.end),
              borderRadius: 999,
              bgcolor: alpha(auraColor(theme, aura), 0.85),
            })}
          />
        ))
      )}
    </Row>
  )

  return (
    <TimelineContext size={size} colorOf={colorOf} tap={tap}>
      <Box
        sx={{
          display: 'grid',
          // (one column, as wide as the space given: the strip scrolls inside it, the readout
          // never widens it)
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: detail ? 2 : 1,
          minHeight: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1,
            gridColumn: '1 / -1',
          }}
        >
          <TimelineControls playing={playing} onPlay={togglePlay} />
          {onOpenDetail && (
            <Tooltip
              arrow
              title={
                <TipCard
                  title={t('teamOpt.timeline.openDetail', 'Detailed timeline')}
                  note={t(
                    'teamOpt.timeline.detailedTip',
                    'The enemy’s auras, every stack, resource and buff over time, each member’s stats at any moment, and the damage as it adds up.'
                  )}
                />
              }
            >
              <ButtonBase
                onClick={onOpenDetail}
                aria-label={t(
                  'teamOpt.timeline.openDetail',
                  'Detailed timeline'
                )}
                sx={{
                  width: 26,
                  minHeight: 26,
                  [coarse]: { width: 34, minHeight: 34 },
                  flexShrink: 0,
                  borderRadius: tokens.radius.control,
                  color: 'text.secondary',
                  border: `1px solid ${tokens.hairlineStrong}`,
                  ...quickSx,
                  ...focusSx,
                  '&:hover': { bgcolor: tokens.hover, color: 'text.primary' },
                  '& svg': { fontSize: 15 },
                }}
              >
                <OpenInFullIcon />
              </ButtonBase>
            </Tooltip>
          )}
          {control}
          {energyToggle && (
            <EnergyToggle
              sim={sim}
              energy={energy}
              members={members}
              on={energyToggle.on}
              onChange={energyToggle.onChange}
              untimed={energyToggle.untimed}
              short={narrow}
            />
          )}
          <Readout
            store={store}
            stretchStore={stretchStore}
            rotationMarks={rotationMarks}
            measured={measured}
            hits={hits}
            touch={touch}
            pin={pin}
            sim={sim}
            members={members}
            teamData={teamData}
            hitAt={hitAt}
            damage={figures ? damage : undefined}
            cumulative={cumulative}
            total={total}
            brief={detail}
            energy={energy}
            narrow={narrow}
          />
        </Box>
        <Box
          sx={(theme) => ({
            position: 'relative',
            isolation: 'isolate',
            borderRadius: detail ? 3 : 2,
            border: `1px solid ${theme.palette.divider}`,
            bgcolor: theme.palette.contentDark.main,
            overflow: 'hidden',
          })}
        >
          <Box
            ref={scrollRef}
            onScroll={measureEdges}
            sx={(theme) => ({
              overflowX: 'auto',
              overflowY: 'hidden',
              // (a pinch zooms the strip, not the page)
              touchAction: 'pan-x pan-y',
              // (a scrollbar that always shows, so more rotations to the right are not missed:
              // drawn in Chrome and Safari, which ignore that drawing while the standard
              // properties are set (the app sets them for every element: reset here); those
              // only where the drawing is not supported (Firefox))
              scrollbarWidth: 'auto',
              scrollbarColor: 'auto',
              '&::-webkit-scrollbar': { height: 10 },
              '&::-webkit-scrollbar-track': { background: 'transparent' },
              '&::-webkit-scrollbar-thumb': {
                borderRadius: 999,
                border: '3px solid transparent',
                backgroundClip: 'padding-box',
                backgroundColor: alpha(theme.palette.text.primary, 0.28),
              },
              '&::-webkit-scrollbar-thumb:hover': {
                backgroundColor: alpha(theme.palette.text.primary, 0.45),
              },
              '@supports not selector(::-webkit-scrollbar)': {
                scrollbarWidth: 'thin',
                scrollbarColor: `${alpha(theme.palette.text.primary, 0.3)} transparent`,
              },
            })}
          >
            <Box
              ref={areaRef}
              role="application"
              tabIndex={0}
              aria-label={t('teamOpt.timeline.label', 'Rotation timeline')}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={onPointerLeave}
              onClickCapture={(e) => {
                if (dragged.current) {
                  dragged.current = false
                  e.stopPropagation()
                  return
                }
                // (a click anywhere lets the stretch go)
                stretchStore.set(undefined)
              }}
              onContextMenu={(e) => {
                if (stretchStore.get()?.live) e.preventDefault()
              }}
              onClick={(e) => {
                if (playingRef.current) setPlaying(false)
                // (a block's strip moves the playhead itself)
                const strip = (e.target as HTMLElement).closest('button')
                if (strip) {
                  if (strip.dataset['opens']) hintAt(e)
                  return
                }
                if (tap.second(e)) openAt(e)
                else if (placeAt(momentOf(e)) && onHit) hintAt(e)
              }}
              onDoubleClick={(e) => {
                if (tap.touch() || (e.target as HTMLElement).closest('button'))
                  return
                openAt(e)
              }}
              onKeyDown={onKeyDown}
              sx={{
                '--timeline-names': `${nameColumn}px`,
                minWidth: nameColumn + totalSeconds * MIN_PX_PER_SECOND,
                width:
                  plotWidth === undefined
                    ? undefined
                    : nameColumn + plotWidth + 12,
                position: 'relative',
                pb: 0.75,
                cursor: 'crosshair',
                outline: 'none',
                userSelect: 'none',
                WebkitTouchCallout: 'none',
                touchAction: 'manipulation',
                '&:focus-visible': {
                  boxShadow: `inset 0 0 0 2px ${alpha(tokens.gold, 0.6)}`,
                },
              }}
            >
              {openHint && (
                <OpenHint key={openHint.id} at={openHint} touch={touch} />
              )}
              <Box
                sx={(th) => ({
                  display: 'flex',
                  height: MARKER_ROW,
                  borderBottom: `1px solid ${alpha(th.palette.text.primary, 0.06)}`,
                })}
              >
                <Box sx={laneLabelSx}>
                  {!narrow && (
                    <Typography
                      noWrap
                      component="span"
                      sx={{ fontSize: 11.5, color: 'text.secondary' }}
                    >
                      {t('teamOpt.timeline.markers', 'Bursts and waits')}
                    </Typography>
                  )}
                </Box>
                <Box sx={{ position: 'relative', flex: 1, mr: 1.5 }}>
                  {bursts.map((a, i) => (
                    <BurstMarker
                      key={`burst${a.start}`}
                      left={pct(a.start)}
                      room={burstRoom[i]}
                      color={colorOf(theme, a.characterKey)}
                      label={
                        <CharacterName
                          characterKey={a.characterKey}
                          gender={gender}
                        />
                      }
                      tooltip={
                        <TipCard
                          title={
                            <CharacterName
                              characterKey={a.characterKey}
                              gender={gender}
                            />
                          }
                          aside={`${seconds(a.start - start)} s`}
                          rows={[
                            {
                              key: 'burst',
                              label: t('teamOpt.timeline.burst', 'Burst'),
                              value: stepText(t, a.text),
                            },
                          ]}
                        />
                      }
                    />
                  ))}
                  {waitMarks.map((w, i) => (
                    <WaitMarker
                      key={`wait${w.characterKey}${w.t}`}
                      left={pct(w.t)}
                      room={waitRoom[i]}
                      color={colorOf(theme, w.characterKey)}
                      energy={!!w.energy}
                      label={
                        w.energy ? (
                          <>
                            <EnerRechIcon />
                            {t('teamOpt.timeline.markerEnergy', {
                              defaultValue: 'Energy {{seconds}} s',
                              seconds: seconds(w.frames),
                            })}
                          </>
                        ) : w.action ? (
                          t('teamOpt.timeline.markerCooldown', {
                            defaultValue: '{{action}} cooldown {{seconds}} s',
                            action: w.action,
                            seconds: seconds(w.frames),
                          })
                        ) : (
                          t('teamOpt.timeline.markerSwap', {
                            defaultValue: 'Swap {{seconds}} s',
                            seconds: seconds(w.frames),
                          })
                        )
                      }
                      tooltip={stallTip(w.characterKey, w)}
                      onPress={() => setPin({ frame: w.t })}
                    />
                  ))}
                </Box>
              </Box>
              {/* the ruler (each rotation's start above the seconds, when several are shown) */}
              <Box
                sx={{
                  display: 'flex',
                  height: rotationMarks.length ? 42 : 26,
                  alignItems: 'flex-end',
                }}
              >
                <Box sx={laneLabelSx} />
                <Box
                  sx={{
                    position: 'relative',
                    flex: 1,
                    height: '100%',
                    mr: 1.5,
                  }}
                >
                  {rotationMarks.map((m, i) => {
                    const name =
                      m.label === 'opener'
                        ? t('teamOpt.timeline.opener', 'Opener')
                        : t('teamOpt.timeline.rotationN', {
                            defaultValue: 'Rotation {{n}}',
                            n: m.label,
                          })
                    return (
                      <Typography
                        key={`r${m.t}`}
                        component="span"
                        title={
                          m.counted
                            ? `${name} · ${t('teamOpt.timeline.countedTag', 'counted')}`
                            : name
                        }
                        sx={(theme) => ({
                          position: 'absolute',
                          left: pct(m.t),
                          top: 3,
                          maxWidth: `calc(${rotationRoom[i]}% - 4px)`,
                          height: 18,
                          px: 0.75,
                          display: 'inline-flex',
                          alignItems: 'center',
                          fontSize: 11,
                          fontWeight: 650,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          color: m.counted ? 'text.primary' : 'text.secondary',
                          bgcolor: m.counted
                            ? alpha(tokens.gold, 0.14)
                            : alpha(theme.palette.text.primary, 0.06),
                          borderLeft: `2px solid ${m.counted ? tokens.gold : alpha(theme.palette.text.primary, 0.45)}`,
                          borderRadius: '0 4px 4px 0',
                        })}
                      >
                        <Box
                          component="span"
                          sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                        >
                          {name}
                          {m.counted &&
                            !narrow &&
                            ` · ${t('teamOpt.timeline.countedTag', 'counted')}`}
                        </Box>
                      </Typography>
                    )
                  })}
                  {marks.map((s) => (
                    <Typography
                      key={s}
                      component="span"
                      sx={{
                        position: 'absolute',
                        left: pct(start + s * FPS),
                        bottom: 4,
                        transform: s ? 'translateX(-50%)' : 'none',
                        fontSize: 11,
                        color: 'text.secondary',
                        whiteSpace: 'nowrap',
                        ...numSx,
                      }}
                    >
                      {s}s
                    </Typography>
                  ))}
                </Box>
              </Box>
              {/* the enemy's auras, and the team's own stacks (the Polestar Field…) */}
              {detail && !!auras.length && auraRow}
              {detail && (
                <TrackGroup
                  tracks={teamTracks}
                  color={tokens.gold}
                  teamData={teamData}
                  store={store}
                  pin={pin}
                  pct={pct}
                  span={span}
                />
              )}
              {members.map((characterKey, order) => (
                <Box key={characterKey} data-lane={characterKey}>
                  <Box
                    sx={(th) => ({
                      display: 'flex',
                      alignItems: 'stretch',
                      height: laneHeight,
                      // (between members: clearer than the lines inside a lane)
                      borderTop: `1px solid ${alpha(th.palette.text.primary, 0.12)}`,
                    })}
                  >
                    <Box
                      sx={[
                        laneLabelSx,
                        {
                          boxShadow: `inset 3px 0 0 ${colorOf(theme, characterKey)}`,
                        },
                      ]}
                    >
                      <MemberAvatar
                        characterKey={characterKey}
                        size={detail ? 28 : 22}
                      />
                      {!narrow && (
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            noWrap
                            sx={{
                              fontSize: size.name,
                              fontWeight: 600,
                              lineHeight: 1.3,
                            }}
                          >
                            <CharacterName
                              characterKey={characterKey}
                              gender={gender}
                            />
                          </Typography>
                          {energy?.gauges[characterKey] && (
                            <MemberEr
                              er={energy.er[characterKey]}
                              need={erShort(energy, characterKey)}
                            />
                          )}
                        </Box>
                      )}
                    </Box>
                    <Box sx={{ position: 'relative', flex: 1, mr: 1.5 }}>
                      {(idle.get(characterKey) ?? []).map((gap) => (
                        <IdleRegion
                          key={`idle${gap.start}`}
                          left={pct(gap.start)}
                          width={span(gap.start, gap.end)}
                          label={gap.names.join(' · ')}
                        >
                          <Waveform
                            start={gap.start}
                            end={gap.end}
                            marks={marksIn(
                              characterKey,
                              gap.start,
                              gap.end,
                              true
                            )}
                            glyphs={glyphsIn(
                              characterKey,
                              gap.start,
                              gap.end,
                              true
                            )}
                            top={figures ? top : 0}
                            color={alpha(colorOf(theme, characterKey), 0.5)}
                            picked={
                              pin?.hit?.characterKey === characterKey
                                ? pin.hit.t
                                : undefined
                            }
                          />
                        </IdleRegion>
                      ))}
                      {/* the second marks, faint */}
                      {marks.map((s) => (
                        <Box
                          key={s}
                          sx={(theme) => ({
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: pct(start + s * FPS),
                            width: '1px',
                            bgcolor: alpha(theme.palette.text.primary, 0.05),
                          })}
                        />
                      ))}
                      {(stalls.get(characterKey) ?? []).map((w) => (
                        <WaitRegion
                          key={`stall-${w.t}`}
                          left={pct(w.t)}
                          width={span(w.t, w.t + w.frames)}
                          color={colorOf(theme, characterKey)}
                          energy={!!w.energy}
                          ariaLabel={`${t('teamOpt.timing.kind.wait', 'Wait')} ${seconds(w.frames)} s`}
                          tooltip={stallTip(characterKey, w)}
                          label={
                            <>
                              {w.energy ? (
                                <EnerRechIcon />
                              ) : (
                                w.action && `${w.action} `
                              )}
                              {seconds(w.frames)} s
                            </>
                          }
                        >
                          <Waveform
                            start={w.t}
                            end={w.t + w.frames}
                            marks={marksIn(characterKey, w.t, w.t + w.frames)}
                            glyphs={glyphsIn(characterKey, w.t, w.t + w.frames)}
                            top={figures ? top : 0}
                            color={alpha(
                              lighten(colorOf(theme, characterKey), 0.3),
                              0.75
                            )}
                            picked={
                              pin?.hit?.characterKey === characterKey
                                ? pin.hit.t
                                : undefined
                            }
                          />
                        </WaitRegion>
                      ))}
                      {(swaps.get(characterKey) ?? []).map((w) => (
                        <SuspenseTooltip
                          key={`swap-${w.start}`}
                          arrow
                          disableInteractive
                          title={
                            <Box sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              <Box sx={{ fontWeight: 700 }}>
                                {t('teamOpt.timing.swap', 'Swap')}:{' '}
                                <CharacterName
                                  characterKey={w.from}
                                  gender={gender}
                                />{' '}
                                →{' '}
                                <CharacterName
                                  characterKey={w.to}
                                  gender={gender}
                                />
                              </Box>
                              {seconds(w.start - start)}–
                              {seconds(w.start - start + w.frames)} s ·{' '}
                              {w.frames} {t('teamOpt.timing.framesShort', 'f')}
                              {w.cooldown > 0 && (
                                <Box sx={{ color: 'text.secondary' }}>
                                  {t('teamOpt.timing.swapCooldown', {
                                    defaultValue:
                                      'Waited {{seconds}} s for the swap cooldown',
                                    seconds: seconds(w.cooldown),
                                  })}
                                </Box>
                              )}
                            </Box>
                          }
                        >
                          <Box
                            aria-label={`${t('teamOpt.timing.swap', 'Swap')} ${seconds(w.start - start)} s`}
                            sx={(theme) => ({
                              position: 'absolute',
                              top: 4,
                              height: laneHeight - 8,
                              // (the wait for the swap cooldown, hatched, then the swap itself)
                              left: pct(w.start - w.cooldown),
                              width: `max(4px, calc(${pct(start + w.cooldown + w.frames)} - 1px))`,
                              display: 'flex',
                              justifyContent: 'flex-end',
                              overflow: 'hidden',
                              borderRadius: 1,
                              color: 'text.secondary',
                              background: w.cooldown
                                ? `linear-gradient(90deg, transparent 0 ${(w.cooldown / (w.cooldown + w.frames)) * 100}%, ${alpha(theme.palette.text.primary, 0.14)} ${(w.cooldown / (w.cooldown + w.frames)) * 100}%), repeating-linear-gradient(135deg, ${alpha(theme.palette.text.primary, 0.12)} 0 4px, transparent 4px 8px)`
                                : alpha(theme.palette.text.primary, 0.14),
                              boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.18)}`,
                              zIndex: 1,
                            })}
                          >
                            {/* the icon, centred on the swap itself (not its cooldown wait); hidden when it
                            would not fit */}
                            <Box
                              sx={{
                                width: `${(w.frames / (w.cooldown + w.frames)) * 100}%`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                containerType: 'inline-size',
                                '& svg': { fontSize: 10 },
                                '@container (max-width: 11px)': {
                                  '& svg': { display: 'none' },
                                },
                              }}
                            >
                              <SwapHorizIcon />
                            </Box>
                          </Box>
                        </SuspenseTooltip>
                      ))}
                      {(blocks.get(characterKey) ?? []).map((a) => {
                        const index = a.index
                        // (the opener's own actions, counted from the start: named, not opened)
                        const action = a.wait
                          ? undefined
                          : index !== undefined
                            ? flat[index]?.action
                            : a.openerIndex !== undefined
                              ? opener[a.openerIndex]?.action
                              : undefined
                        const isSelected =
                          index !== undefined && index === selected
                        const isEdited =
                          index !== undefined && edited.has(index)
                        // (a part of an action and its state, in words: the action, a wait
                        // in the state, or out of range while it lasts)
                        const partName = (p: typeof a, head?: string) =>
                          p.outOfRange
                            ? t(
                                'teamOpt.timeline.partOutOfRange',
                                'Out of range: clouds wait'
                              )
                            : head
                              ? head
                              : p.wait
                                ? t('teamOpt.timeline.partWait', {
                                    defaultValue: '{{state}} · wait',
                                    state:
                                      p.during ??
                                      t('teamOpt.timing.kind.wait', 'Wait'),
                                  })
                                : p.text
                        const rangeLabel = a.outOfRange
                          ? t('teamOpt.timing.kind.outOfRange', 'Out of range')
                          : undefined
                        const own = a.wait
                          ? (rangeLabel ??
                            a.during ??
                            t('teamOpt.timing.kind.wait', 'Wait'))
                          : action
                            ? (a.variant?.label ?? actionName(t, action))
                            : a.energySkill
                              ? t(
                                  'teamOpt.timing.energySkill',
                                  'Skill again, while the Burst waits for Energy'
                                )
                              : t('teamOpt.timing.entry', 'Entry (automatic)')
                        // (an action with the state it leaves its member in: named for both)
                        const state = a.parts?.find((p) => p.during)?.during
                        const name = state ? `${own} · ${state}` : own
                        const tooltip = (
                          <Box sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            <Box sx={{ fontWeight: 700 }}>
                              {name}
                              {a.text && (
                                <Box
                                  component="span"
                                  sx={{
                                    ml: 0.75,
                                    fontFamily: 'ui-monospace, monospace',
                                    opacity: 0.7,
                                  }}
                                >
                                  {stepText(t, a.text)}
                                </Box>
                              )}
                            </Box>
                            {seconds(a.start - start)}–
                            {seconds(a.start - start + a.frames)} s · {a.frames}{' '}
                            {t('teamOpt.timing.framesShort', 'f')}
                            {a.parts && (
                              // (each part: what it is in words, when, how long)
                              <Box
                                sx={{
                                  display: 'grid',
                                  gridTemplateColumns: 'auto auto auto',
                                  columnGap: 1.5,
                                  rowGap: 0.25,
                                  mt: 0.5,
                                  opacity: 0.9,
                                }}
                              >
                                {a.parts.map((p, i) => (
                                  <Fragment key={p.start}>
                                    <Box
                                      component="span"
                                      sx={{
                                        whiteSpace: 'nowrap',
                                        color: p.outOfRange
                                          ? 'warning.light'
                                          : undefined,
                                      }}
                                    >
                                      {partName(p, i === 0 ? own : undefined)}
                                    </Box>
                                    <span>
                                      {seconds(p.start - start)}–
                                      {seconds(p.start - start + p.frames)} s
                                    </span>
                                    <Box
                                      component="span"
                                      sx={{ color: 'text.secondary' }}
                                    >
                                      {seconds(p.frames)} s
                                    </Box>
                                  </Fragment>
                                ))}
                              </Box>
                            )}
                            {isEdited && (
                              <Box sx={{ color: 'primary.main' }}>
                                {t('teamOpt.timing.edited', 'Edited')}
                              </Box>
                            )}
                            {index !== undefined && (
                              <Box sx={{ color: 'text.secondary' }}>
                                {touch
                                  ? t(
                                      'teamOpt.timeline.openHintTouch',
                                      'Double-tap to open'
                                    )
                                  : t(
                                      'teamOpt.timeline.openHint',
                                      'Double-click to open'
                                    )}
                              </Box>
                            )}
                          </Box>
                        )
                        const open = () => {
                          opened()
                          onAction?.({
                            characterKey,
                            start: a.start,
                            frames: a.frames,
                            text: a.text,
                          })
                          if (index !== undefined) onSelect(index)
                        }
                        const label = a.parts
                          ? `${stepText(t, a.text)}${state ? ` · ${state}` : ''}`
                          : rangeLabel
                            ? 'OUT'
                            : a.during
                              ? `${a.during} ${stepText(t, a.text)}`
                              : stepText(t, a.text)
                        const color = colorOf(theme, characterKey)
                        return (
                          <Region
                            key={`${a.start}-${a.index ?? (a.wait ? 'wait' : 'entry')}`}
                            left={pct(a.start)}
                            width={`max(3px, calc(${pct(start + a.frames)} - 1px))`}
                            color={color}
                            label={label}
                            short={
                              label
                                .replace(/\[[^\]]*\]/g, '')
                                .replace(/ · .*$/, '')
                                .trim() || label
                            }
                            name={
                              action && !a.wait && !a.parts ? own : undefined
                            }
                            aside={`${a.frames} ${t('teamOpt.timing.framesShort', 'f')}`}
                            strong={!!a.frameKey?.startsWith('burst')}
                            pressable={index !== undefined}
                            selected={isSelected}
                            edited={isEdited}
                            muted={!!a.wait && !a.parts}
                            tooltip={tooltip}
                            ariaLabel={`${name} ${seconds(a.start - start)} s`}
                            onPick={() =>
                              setPin({
                                frame: a.start,
                                hit: hits.find((h) => h.t === a.start),
                              })
                            }
                            onOpen={open}
                          >
                            {/* (out of range while its state lasts: a hatched band where it is) */}
                            {a.parts
                              ?.filter((p) => p.outOfRange && a.frames > 0)
                              .map((p) => (
                                <Box
                                  key={`out${p.start}`}
                                  aria-hidden
                                  sx={(theme) => ({
                                    position: 'absolute',
                                    top: REGION_STRIP,
                                    bottom: 0,
                                    left: `${((p.start - a.start) / a.frames) * 100}%`,
                                    width: `${(p.frames / a.frames) * 100}%`,
                                    zIndex: 1,
                                    pointerEvents: 'none',
                                    containerType: 'inline-size',
                                    backgroundImage: `repeating-linear-gradient(135deg, ${alpha(theme.palette.warning.light, 0.22)} 0 3px, transparent 3px 7px)`,
                                    borderLeft: `1px dashed ${alpha(theme.palette.warning.light, 0.6)}`,
                                    borderRight: `1px dashed ${alpha(theme.palette.warning.light, 0.6)}`,
                                    '& .out-label': {
                                      position: 'absolute',
                                      left: 3,
                                      bottom: 1,
                                      fontSize: 9.5,
                                      fontWeight: 650,
                                      whiteSpace: 'nowrap',
                                      color: 'warning.light',
                                    },
                                    '@container (max-width: 64px)': {
                                      '& .out-label': { display: 'none' },
                                    },
                                  })}
                                >
                                  <span className="out-label">
                                    {t(
                                      'teamOpt.timeline.outOfRangeShort',
                                      'out of range'
                                    )}
                                  </span>
                                </Box>
                              ))}
                            <Waveform
                              start={a.start}
                              end={a.start + a.frames}
                              marks={marksIn(
                                characterKey,
                                a.start,
                                a.start + a.frames
                              )}
                              glyphs={glyphsIn(
                                characterKey,
                                a.start,
                                a.start + a.frames
                              )}
                              top={figures ? top : 0}
                              color={lighten(color, 0.38)}
                              picked={
                                pin?.hit?.characterKey === characterKey
                                  ? pin.hit.t
                                  : undefined
                              }
                            />
                          </Region>
                        )
                      })}
                    </Box>
                  </Box>
                  {rows.energy?.gauges[characterKey] && (
                    <EnergyReveal
                      order={order}
                      color={colorOf(theme, characterKey)}
                      leaving={rows.leaving}
                      working={rows.working}
                    >
                      <EnergyRow
                        characterKey={characterKey}
                        gauge={rows.energy.gauges[characterKey]!}
                        er={rows.energy.er[characterKey]}
                        need={erShort(rows.energy, characterKey)}
                        never={rows.energy.never
                          .filter((n) => n.character === characterKey)
                          .map((n) => n.frame)}
                        skipped={rows.energy.skipped.filter(
                          (w) => w.character === characterKey
                        )}
                        detail={detail}
                        store={store}
                        pin={pin}
                        start={start}
                        length={length}
                        pct={pct}
                      />
                    </EnergyReveal>
                  )}
                  {detail && (
                    <TrackGroup
                      tracks={memberTracks(characterKey)}
                      characterKey={characterKey}
                      teamData={teamData}
                      store={store}
                      pin={pin}
                      pct={pct}
                      span={span}
                    />
                  )}
                </Box>
              ))}
              {!detail && (
                <>
                  <Box
                    sx={(th) => ({
                      display: 'flex',
                      height: 26,
                      borderTop: `1px solid ${alpha(th.palette.text.primary, 0.06)}`,
                    })}
                  >
                    <Box sx={[laneLabelSx, groupLabelSx]}>
                      <GroupToggle
                        open={groups.open('team')}
                        label={t(
                          'teamOpt.timeline.groupTeam',
                          'Team and enemy'
                        )}
                        count={
                          teamTracks.length +
                          (auras.length ? 1 : 0) +
                          (reactionRow ? 1 : 0)
                        }
                        onToggle={() => groups.toggle('team')}
                      />
                    </Box>
                  </Box>
                  {groups.open('team') && (
                    <>
                      {!!auras.length && auraRow}
                      {reactionRow}
                      <TrackGroup
                        tracks={teamTracks}
                        color={tokens.gold}
                        teamData={teamData}
                        store={store}
                        pin={pin}
                        pct={pct}
                        span={span}
                      />
                    </>
                  )}
                  <Box
                    sx={(th) => ({
                      display: 'flex',
                      height: 26,
                      borderTop: `1px solid ${alpha(th.palette.text.primary, 0.06)}`,
                    })}
                  >
                    <Box sx={[laneLabelSx, groupLabelSx]}>
                      <GroupToggle
                        open={groups.open('buffs')}
                        label={t(
                          'teamOpt.timeline.groupBuffs',
                          'Buffs and stacks'
                        )}
                        count={tracks.filter((x) => x.group !== 'team').length}
                        onToggle={() => groups.toggle('buffs')}
                      />
                    </Box>
                  </Box>
                  {groups.open('buffs') &&
                    members.map(
                      (characterKey) =>
                        !!memberTracks(characterKey).length && (
                          <Box key={characterKey}>
                            <Box sx={{ display: 'flex', height: 22 }}>
                              <Box
                                sx={[
                                  laneLabelSx,
                                  groupLabelSx,
                                  {
                                    pr: 1.5,
                                    borderRadius: '0 4px 4px 0',
                                    boxShadow: `inset 3px 0 0 ${colorOf(theme, characterKey)}`,
                                  },
                                ]}
                              >
                                <MemberAvatar
                                  characterKey={characterKey}
                                  size={16}
                                />
                                <Typography
                                  noWrap
                                  component="span"
                                  sx={{
                                    fontSize: 11.5,
                                    fontWeight: 600,
                                    minWidth: 0,
                                  }}
                                >
                                  <CharacterName
                                    characterKey={characterKey}
                                    gender={gender}
                                  />
                                </Typography>
                              </Box>
                            </Box>
                            <TrackGroup
                              tracks={memberTracks(characterKey)}
                              characterKey={characterKey}
                              teamData={teamData}
                              store={store}
                              pin={pin}
                              pct={pct}
                              span={span}
                            />
                          </Box>
                        )
                    )}
                </>
              )}
              {/* juanlab: the on-field member's reactions, a mark each where it lands */}
              {!!fieldReactions.length && (
                <Row
                  top
                  label={t('teamOpt.timeline.reactionList.label', 'Reactions')}
                  value={
                    <Box
                      component="span"
                      sx={{ ...valueSx, color: 'text.secondary' }}
                    >
                      {fieldReactions.length}
                    </Box>
                  }
                >
                  {fieldReactions.map((e, i) => (
                    <Tooltip
                      key={`${e.t}.${i}`}
                      disableInteractive
                      placement="top"
                      title={
                        <>
                          {reactionSeconds(e.t)} s ·{' '}
                          <CharacterName
                            characterKey={e.characterKey}
                            gender={gender}
                          />
                          {e.label && (
                            <>
                              {' · '}
                              {e.path ? (
                                <HitLabel
                                  label={e.label}
                                  data={teamData?.[e.characterKey]?.target}
                                  path={e.path}
                                />
                              ) : (
                                e.label
                              )}
                            </>
                          )}
                          {' · '}
                          {fieldReactionName(e)}
                        </>
                      }
                    >
                      <Box
                        role="img"
                        aria-label={fieldReactionName(e)}
                        sx={(theme) => ({
                          position: 'absolute',
                          top: '50%',
                          left: pct(e.t),
                          width: 7,
                          height: 7,
                          transform: 'translate(-50%, -50%) rotate(45deg)',
                          borderRadius: '1px',
                          bgcolor: fieldReactionColor(theme, e.reaction),
                          // (reverse Melt and Vaporize: hollow, the weaker ×1.5)
                          ...(e.direction === 'reverse'
                            ? {
                                bgcolor: 'transparent',
                                boxShadow: `inset 0 0 0 1.5px ${fieldReactionColor(theme, e.reaction)}`,
                              }
                            : {}),
                          cursor: 'default',
                        })}
                      />
                    </Tooltip>
                  ))}
                </Row>
              )}
              {/* the damage as it lands (a bar a hit), and as it adds up (the line) */}
              {detail && figures && (
                <Row
                  label={t('teamOpt.timeline.damage', 'Damage')}
                  height={64}
                  top
                  value={
                    <DamageValue
                      store={store}
                      pin={pin}
                      cumulative={cumulative}
                      total={total}
                    />
                  }
                >
                  <Box
                    component="svg"
                    viewBox="0 0 1000 100"
                    preserveAspectRatio="none"
                    sx={{
                      position: 'absolute',
                      inset: '6px 0 4px 0',
                      width: '100%',
                      height: 'calc(100% - 10px)',
                      overflow: 'visible',
                    }}
                  >
                    <polyline
                      fill="none"
                      stroke={alpha(tokens.gold, 0.7)}
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      points={[
                        '0,100',
                        ...cumulative.flatMap((c, i) => {
                          const x = ((c.t - start) / length) * 1000
                          const before = cumulative[i - 1]?.total ?? 0
                          return [
                            `${x},${100 - (before / total) * 100}`,
                            `${x},${100 - (c.total / total) * 100}`,
                          ]
                        }),
                        '1000,0',
                      ].join(' ')}
                    />
                  </Box>
                  {members.map((characterKey) =>
                    [...(byMember.get(characterKey) ?? [])].map(
                      ([frame, d]) => (
                        <Box
                          key={`${characterKey}${frame}`}
                          sx={(theme) => ({
                            position: 'absolute',
                            bottom: 4,
                            left: pct(frame),
                            width: '3px',
                            ml: '-1px',
                            height: `max(2px, ${(d / top) * 70}%)`,
                            borderRadius: '2px 2px 0 0',
                            bgcolor: alpha(colorOf(theme, characterKey), 0.85),
                          })}
                        />
                      )
                    )
                  )}
                </Row>
              )}
              {/* the pinned moment, and the one pointed at */}
              <Box
                ref={plotRef}
                sx={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: nameColumn,
                  right: 12,
                  pointerEvents: 'none',
                  zIndex: 2,
                }}
              >
                {/* where each rotation starts: a line through every row, under its flag */}
                {rotationMarks.map(
                  (m) =>
                    m.t > start && (
                      <Box
                        key={`rot${m.t}`}
                        aria-hidden
                        sx={(theme) => ({
                          position: 'absolute',
                          top: lineTop,
                          bottom: 4,
                          left: pct(m.t),
                          borderLeft: `1px solid ${m.counted ? alpha(tokens.gold, 0.55) : alpha(theme.palette.text.primary, 0.32)}`,
                        })}
                      />
                    )
                )}
                <StretchBand
                  store={stretchStore}
                  start={start}
                  length={length}
                  top={lineTop}
                />
                {pin && (
                  <Box
                    sx={{
                      position: 'absolute',
                      top: lineTop,
                      bottom: 4,
                      left: pct(pin.frame),
                      width: '1px',
                      bgcolor: tokens.gold,
                      '&::before': playheadHead(tokens.gold),
                      transition: `left .16s ${tokens.ease}`,
                      '@media (prefers-reduced-motion: reduce)': {
                        transition: 'none',
                      },
                    }}
                  />
                )}
                <Box
                  ref={lineRef}
                  sx={(theme) => ({
                    position: 'absolute',
                    top: lineTop,
                    bottom: 4,
                    width: '1px',
                    opacity: 0,
                    bgcolor: alpha(theme.palette.text.primary, 0.35),
                    transition: 'opacity .12s',
                  })}
                />
              </Box>
            </Box>
          </Box>
          {/* more of the strip to the left or right: a soft fade on that side */}
          {(['left', 'right'] as const).map((side) => (
            <Box
              key={side}
              aria-hidden
              sx={(theme) => ({
                position: 'absolute',
                top: 0,
                bottom: 10,
                [side]: side === 'left' ? nameColumn : 0,
                width: 40,
                pointerEvents: 'none',
                zIndex: 3,
                opacity: edges[side] ? 1 : 0,
                transition: 'opacity .16s',
                background: `linear-gradient(to ${side}, ${alpha(theme.palette.contentDark.main, 0)}, ${theme.palette.contentDark.main})`,
              })}
            />
          ))}
        </Box>
        {detail && shown && (
          <MomentPanel
            frame={shown.frame}
            hit={shown.hit}
            roomy={detail}
            members={members}
            sim={sim}
            tracks={tracks}
            teamData={teamData}
            stats={stats}
            effects={effects}
            damage={figures ? damage : undefined}
          />
        )}
      </Box>
    </TimelineContext>
  )
})

/* ---------- each member's Energy ---------- */

/** A short tooltip: its title (a time or state beside it), label and value rows, a short note */
/** An ER (×100%) as the timeline shows it, in % */
const erFigure = (er: number | undefined) => Math.round((er ?? 1) * 1000) / 10
/** A member's ER under what the calculator needs for its counted rotations: what makes it wait */
const erShort = (energy: TimelineEnergy, characterKey: CharacterKey) => {
  const need = energy.need[characterKey]
  return need !== undefined && erFigure(energy.er[characterKey]) < need - 0.05
    ? need
    : undefined
}

function TipCard({
  title,
  aside,
  rows,
  note,
}: {
  title: ReactNode
  aside?: ReactNode
  rows?: { key: string; label: ReactNode; value: ReactNode; color?: string }[]
  note?: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 0.625,
        minWidth: 132,
        py: 0.25,
        ...numSx,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5 }}>
        <Box sx={{ flex: 1, fontSize: 12.5, fontWeight: 700 }}>{title}</Box>
        {aside && (
          <Box
            sx={{
              fontSize: 11.5,
              color: 'text.secondary',
              whiteSpace: 'nowrap',
            }}
          >
            {aside}
          </Box>
        )}
      </Box>
      {!!rows?.length && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'auto auto',
            columnGap: 2.5,
            rowGap: 0.375,
            fontSize: 12,
          }}
        >
          {rows.flatMap((row) => [
            <Box key={`${row.key}-label`} sx={{ color: 'text.secondary' }}>
              {row.label}
            </Box>,
            <Box
              key={`${row.key}-value`}
              sx={{
                textAlign: 'right',
                fontWeight: 650,
                color: row.color ?? 'text.primary',
              }}
            >
              {row.value}
            </Box>,
          ])}
        </Box>
      )}
      {note && <Box sx={{ fontSize: 11, color: 'text.secondary' }}>{note}</Box>}
    </Box>
  )
}

const energyFigure = (value: number) => Math.floor(value + 1e-6)

/** A gauge's Energy at a frame: after its last change by then (its points in frame order) */
function energyAt(gauge: EnergyGauge, frame: number) {
  const { points } = gauge
  let found = points[0]?.energy ?? 0
  let low = 0
  let high = points.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (points[mid].frame <= frame) {
      found = points[mid].energy
      low = mid + 1
    } else high = mid - 1
  }
  return found
}

/** A member's ER beside its name while Energy shows (short of what its rotations need: marked) */
function MemberEr({
  er,
  need,
}: {
  er: number | undefined
  /** The ER (%) its counted rotations need, when its build is under it */
  need: number | undefined
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip
      arrow
      placement="top-start"
      title={
        <TipCard
          title={t('teamOpt.timeline.energyAt', {
            defaultValue: 'Energy at {{er}}% ER',
            er: erFigure(er),
          })}
          rows={
            need === undefined
              ? undefined
              : [
                  {
                    key: 'need',
                    label: t('teamOpt.timeline.erNeeded', 'Needs'),
                    value: `${need}%`,
                    color: 'error.main',
                  },
                ]
          }
          note={t(
            'teamOpt.timeline.energyLegend',
            '● caught  ○ off-field particles  ◆ Energy from a weapon, set or skill'
          )}
        />
      }
    >
      <Typography
        noWrap
        component="span"
        sx={{
          display: 'block',
          fontSize: 11,
          lineHeight: 1.35,
          color: 'text.secondary',
          ...numSx,
        }}
      >
        <EnerRechIcon
          titleAccess={t('teamOpt.timeline.energy', 'Energy')}
          sx={{ fontSize: '1.1em', verticalAlign: '-0.2em', mr: 0.375 }}
        />
        {erFigure(er)}%
        {need !== undefined && (
          <Box component="span" sx={{ color: 'error.main', fontWeight: 650 }}>
            {` / ${need}%`}
          </Box>
        )}
      </Typography>
    </Tooltip>
  )
}

/** How long Energy's rows take to go once it is hidden (ms) */
const ENERGY_FOLD = 320

/**
 * The Energy the rows draw: the timeline's; while it is worked out again (still shown) the last
 * one, under a passing light; just hidden, the last one while the rows fold away
 */
function useRowsEnergy(energy: TimelineEnergy | undefined, on: boolean) {
  const [kept, setKept] = useState(energy)
  if (energy && energy !== kept) setKept(energy)
  const leaving = !energy && !on && !!kept
  useEffect(() => {
    if (!leaving) return undefined
    const id = setTimeout(() => setKept(undefined), ENERGY_FOLD)
    return () => clearTimeout(id)
  }, [leaving])
  return {
    energy: energy ?? kept,
    leaving,
    working: !energy && on && !!kept,
  }
}

/**
 * A member's Energy row arriving: it unfolds (the lanes under it eased down) and its gauge draws
 * itself left to right behind a light of the member's colour, each member a little after the one
 * above (`order`); leaving, it is wiped the same way and folds
 */
function EnergyReveal({
  order,
  color,
  leaving,
  working,
  children,
}: {
  order: number
  color: string
  leaving: boolean
  working: boolean
  children: ReactNode
}) {
  const delay = order * 70
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateRows: '1fr',
        animation: leaving
          ? `energyRowFold 240ms ${ease.silk} ${30 + order * 15}ms forwards`
          : `energyRowUnfold .42s ${ease.silk} ${delay}ms backwards`,
        '@keyframes energyRowUnfold': {
          from: { gridTemplateRows: '0fr', opacity: 0 },
          to: { gridTemplateRows: '1fr', opacity: 1 },
        },
        '@keyframes energyRowFold': {
          from: { gridTemplateRows: '1fr', opacity: 1 },
          to: { gridTemplateRows: '0fr', opacity: 0 },
        },
        '& > .energy-fold': { minHeight: 0, ...(working && workingSx) },
        '& .energy-plot': {
          animation: leaving
            ? `energyPlotWipe .2s ${ease.silk} forwards`
            : `energyPlotDraw .9s ${ease.silk} ${delay + 90}ms backwards`,
        },
        '@keyframes energyPlotDraw': {
          from: { clipPath: 'inset(-12px 100% -12px 0)' },
          to: { clipPath: 'inset(-12px 0 -12px 0)' },
        },
        '@keyframes energyPlotWipe': {
          from: { clipPath: 'inset(-12px 0 -12px 0)' },
          to: { clipPath: 'inset(-12px 0 -12px 100%)' },
        },
        // (the light at the drawing edge: a 200% wide band whose middle crosses the row as it draws)
        '& .energy-plot::after': {
          content: '""',
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: 0,
          background: `linear-gradient(90deg, transparent 43%, ${alpha(color, 0.4)} 49.7%, ${alpha('#fff', 0.7)} 50%, transparent 50.25%)`,
          backgroundSize: '200% 100%',
          animation: leaving
            ? 'none'
            : `energyPlotLight .9s ${ease.silk} ${delay + 90}ms backwards`,
        },
        '@keyframes energyPlotLight': {
          from: { backgroundPosition: '100% 0', opacity: 1 },
          '85%': { opacity: 1 },
          to: { backgroundPosition: '0% 0', opacity: 0 },
        },
        [reducedMotion]: {
          animation: 'none',
          '& .energy-plot, & .energy-plot::after': { animation: 'none' },
        },
      }}
    >
      <div className="energy-fold">{children}</div>
    </Box>
  )
}

/**
 * A member's Energy under its lane (the timed ER calculator's): its gauge as the rotation fills
 * and spends it at the member's ER, shaded while it charges and faint while full, a dot where
 * particles add to it (filled: caught on the field), and a Burst short of Energy marked
 */
function EnergyRow({
  characterKey,
  gauge,
  er,
  need,
  never,
  skipped,
  detail,
  store,
  pin,
  start,
  length,
  pct,
}: {
  characterKey: CharacterKey
  gauge: EnergyGauge
  er: number | undefined
  /** The ER (%) its counted rotations need, when its build is under it */
  need: number | undefined
  /** Its Bursts that never have the Energy (frames) */
  never: readonly number[]
  /** Its energy weapon's triggers its cooldown left out: which, when, and when it was ready */
  skipped: readonly { weapon: WeaponKey; frame: number; ready: number }[]
  /** The detailed view: the gains a full gauge took none of too */
  detail: boolean
  store: MomentStore
  pin: TimelinePin | undefined
  start: number
  length: number
  pct: (frame: number) => string
}) {
  const theme = useTheme()
  const colorOf = useLaneColor()
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const size = useContext(SizeContext)
  // (avatars only beside the lanes: its ER goes on the line above it, as the name's place is gone)
  const narrow = narrowNames(size)
  // its own band under the lane's actions: apart from them, and room under it before the next lane
  const band = narrow
    ? { top: 2, height: size.track, below: 7 }
    : { top: 5, height: size.track, below: 9 }
  const height = band.top + band.height + band.below
  const end = start + length
  const full = gauge.capacity - SHORT_ENERGY
  // (the gauge as steps: each level it holds in the view, and each change between them)
  const steps = useMemo(() => {
    const x = (frame: number) => ((frame - start) / length) * 1000
    let energy = energyAt(gauge, start)
    let from = 0
    const levels: { key: number; x1: number; x2: number; energy: number }[] = []
    const changes: { key: number; x: number; from: number; to: number }[] = []
    for (const p of gauge.points) {
      if (p.frame <= start || p.frame >= end || p.energy === energy) continue
      levels.push({ key: levels.length, x1: from, x2: x(p.frame), energy })
      changes.push({
        key: changes.length,
        x: x(p.frame),
        from: energy,
        to: p.energy,
      })
      energy = p.energy
      from = x(p.frame)
    }
    levels.push({ key: levels.length, x1: from, x2: 1000, energy })
    return { levels, changes }
  }, [gauge, start, end, length])
  const y = (energy: number) => 100 - Math.min(1, energy / gauge.capacity) * 100
  const inView = (frame: number) => frame >= start && frame < end
  const top = (energy: number) =>
    `${band.top + 3 + (1 - Math.min(1, energy / gauge.capacity)) * (band.height - 6)}px`
  return (
    <Row
      indent
      height={height}
      accent={colorOf(theme, characterKey)}
      label={narrow ? <MemberEr er={er} need={need} /> : null}
      value={<EnergyValue gauge={gauge} store={store} pin={pin} />}
    >
      <Box className="energy-plot" sx={{ position: 'absolute', inset: 0 }}>
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            top: band.top,
            height: band.height,
            left: 0,
            right: 0,
            borderRadius: '4px',
            bgcolor: alpha(theme.palette.text.primary, 0.035),
          }}
        />
        <Box
          component="svg"
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden
          sx={{
            position: 'absolute',
            top: band.top + 3,
            height: band.height - 6,
            left: 0,
            width: '100%',
            overflow: 'visible',
            color: colorOf(theme, characterKey),
          }}
        >
          {steps.levels.map(
            (l) =>
              l.energy > 0 &&
              l.energy < full && (
                <rect
                  key={l.key}
                  x={l.x1}
                  y={y(l.energy)}
                  width={Math.max(0, l.x2 - l.x1)}
                  height={100 - y(l.energy)}
                  fill="currentColor"
                  fillOpacity="0.12"
                />
              )
          )}
          {steps.levels.map((l) => (
            <line
              key={l.key}
              x1={l.x1}
              x2={l.x2}
              y1={y(l.energy)}
              y2={y(l.energy)}
              stroke="currentColor"
              strokeOpacity={l.energy < full ? 0.95 : 0.4}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {steps.changes.map((c) => (
            <line
              key={c.key}
              x1={c.x}
              x2={c.x}
              y1={y(c.from)}
              y2={y(c.to)}
              stroke="currentColor"
              strokeOpacity="0.95"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </Box>
        {groupArrivals(gauge.arrivals.filter((a) => inView(a.frame))).map(
          (group) => {
            const [first] = group
            const last = group.at(-1)!
            // (on a full gauge they give nothing: left out, but in the detailed view faint; a
            // weapon's, set's or kit's own Energy stays faint in both, given and lost)
            const wasted = last.after - first.before < SHORT_ENERGY
            const gift = group.some((a) => a.flat && a.item)
            if (wasted && !detail && !gift) return null
            // (particles over flat Energy, for the mark's look)
            const lead = group.find((a) => !a.flat) ?? first
            const name = (a: EnergyArrival) => (
              <>
                {a.item ? (
                  energyItemName(t, a.item)
                ) : a.source ? (
                  <CharacterName characterKey={a.source} gender={gender} />
                ) : null}
                {!a.flat && (
                  <> {t('teamOpt.timeline.particles', 'particles')}</>
                )}
              </>
            )
            const kept = (a: EnergyArrival) => a.after - a.before
            const gain = (a: EnergyArrival) =>
              `+${Math.round(a.energy * 10) / 10}`
            // (a gauge filled by it keeps only the rest)
            const capped = (a: EnergyArrival) => kept(a) < a.energy - 0.05
            const keptText = (a: EnergyArrival) =>
              kept(a) < 0.05
                ? t('teamOpt.timeline.keptNone', 'None, gauge full')
                : t('teamOpt.timeline.keptSome', {
                    defaultValue: '+{{kept}}, gauge full',
                    kept: Math.round(kept(a) * 10) / 10,
                  })
            const single = group.length === 1
            return (
              <SuspenseTooltip
                key={`${first.frame}-${first.source}-${first.item?.key}-${first.energy}`}
                arrow
                disableInteractive
                title={
                  <TipCard
                    title={
                      single
                        ? name(first)
                        : t('teamOpt.timeline.energyGains', 'Energy gained')
                    }
                    aside={`${seconds(first.frame - start)} s`}
                    rows={
                      single
                        ? [
                            ...(first.item && first.source
                              ? [
                                  {
                                    key: 'from',
                                    label: t('teamOpt.timeline.from', 'From'),
                                    value: (
                                      <CharacterName
                                        characterKey={first.source}
                                        gender={gender}
                                      />
                                    ),
                                  },
                                ]
                              : []),
                            ...(first.chance !== undefined
                              ? [
                                  {
                                    key: 'chance',
                                    label: t(
                                      'teamOpt.timeline.chance',
                                      'Chance'
                                    ),
                                    value: `${Math.round(first.chance * 100)}%`,
                                  },
                                ]
                              : []),
                            {
                              key: 'gain',
                              label: first.flat
                                ? t('teamOpt.timeline.restored', 'Restored')
                                : first.caught
                                  ? t('teamOpt.timeline.caught', 'Caught')
                                  : t('teamOpt.timeline.offField', 'Off-field'),
                              value: gain(first),
                            },
                            ...(capped(first)
                              ? [
                                  {
                                    key: 'kept',
                                    label: t('teamOpt.timeline.kept', 'Kept'),
                                    value: keptText(first),
                                  },
                                ]
                              : []),
                            {
                              key: 'gauge',
                              label: t('teamOpt.timeline.gauge', 'Gauge'),
                              value: `${energyFigure(first.after)}/${gauge.capacity}`,
                            },
                          ]
                        : [
                            // (each gain as it came, in order: a later one may find the gauge full)
                            ...group.map((a, i) => ({
                              key: `gain${i}`,
                              label: (
                                <>
                                  {name(a)}
                                  {a.chance !== undefined &&
                                    ` · ${Math.round(a.chance * 100)}%`}
                                </>
                              ),
                              value: capped(a)
                                ? `${gain(a)} · ${keptText(a)}`
                                : gain(a),
                            })),
                            {
                              key: 'gauge',
                              label: t('teamOpt.timeline.gauge', 'Gauge'),
                              value: `${energyFigure(first.before)} → ${energyFigure(last.after)}/${gauge.capacity}`,
                            },
                          ]
                    }
                  />
                }
              >
                <Box
                  sx={(theme) => {
                    const color = lead.source
                      ? colorOf(theme, lead.source)
                      : theme.palette.text.secondary
                    const surface = theme.palette.contentDark.main
                    const dot = wasted
                      ? gift
                        ? 5
                        : 4
                      : !lead.caught
                        ? 4
                        : size === ROOMY
                          ? 7
                          : 6
                    return {
                      position: 'absolute',
                      left: pct(first.frame),
                      top: top(last.after),
                      width: dot,
                      height: dot,
                      ml: `${-dot / 2}px`,
                      mt: `${-dot / 2}px`,
                      // (flat Energy, from a weapon, set or kit: a diamond)
                      borderRadius: lead.flat ? '1px' : '50%',
                      ...(lead.flat && { transform: 'rotate(45deg)' }),
                      bgcolor: lead.caught ? color : surface,
                      boxShadow: lead.caught
                        ? `0 0 0 1.5px ${surface}`
                        : `inset 0 0 0 1px ${color}, 0 0 0 1px ${surface}`,
                      opacity: wasted
                        ? gift
                          ? 0.55
                          : 0.35
                        : lead.caught
                          ? 1
                          : 0.7,
                      zIndex: 1,
                    }
                  }}
                />
              </SuspenseTooltip>
            )
          }
        )}
        {skipped
          .filter((w) => inView(w.frame))
          .map((w) => (
            <Tooltip
              key={`skip${w.frame}${w.weapon}`}
              arrow
              disableInteractive
              title={
                <TipCard
                  title={energyItemName(t, { kind: 'weapon', key: w.weapon })}
                  aside={`${seconds(w.frame - start)} s`}
                  rows={[
                    {
                      key: 'cooldown',
                      label: t('teamOpt.timeline.skippedEnergy', 'No Energy'),
                      value: t('teamOpt.timeline.readyAt', {
                        defaultValue: 'ready at {{seconds}} s',
                        seconds: seconds(w.ready - start),
                      }),
                    },
                  ]}
                  note={t(
                    'teamOpt.timeline.skippedEnergyNote',
                    'It would have given Energy here, but its cooldown had not ended.'
                  )}
                />
              }
            >
              <Box
                sx={(theme) => ({
                  position: 'absolute',
                  left: pct(w.frame),
                  top: top(energyAt(gauge, w.frame)),
                  width: 6,
                  height: 6,
                  ml: '-3px',
                  mt: '-3px',
                  borderRadius: '1px',
                  transform: 'rotate(45deg)',
                  border: `1px dashed ${colorOf(theme, characterKey)}`,
                  bgcolor: theme.palette.contentDark.main,
                  opacity: 0.8,
                  zIndex: 1,
                })}
              />
            </Tooltip>
          ))}
        {gauge.casts
          .filter((c) => inView(c.frame))
          .map((c) => {
            const short = c.short > SHORT_ENERGY
            // (a short Burst that doesn't wait: a warm-up one, before the counted rotations)
            const lacking = short && never.includes(c.frame)
            const color = short ? 'error.main' : undefined
            return (
              <Tooltip
                key={c.frame}
                arrow
                disableInteractive
                title={
                  <TipCard
                    title={t('teamOpt.timeline.burst', 'Burst')}
                    aside={`${seconds(c.frame - start)} s`}
                    rows={[
                      {
                        key: 'energy',
                        label: t('teamOpt.timeline.energy', 'Energy'),
                        value: `${energyFigure(c.energy)}/${c.cost}`,
                        color,
                      },
                    ]}
                    note={
                      lacking
                        ? t(
                            'teamOpt.timeline.burstNever',
                            'Never enough within 30 s'
                          )
                        : short
                          ? t(
                              'teamOpt.timeline.burstWarmup',
                              'Warm-up rotation, not counted: plays short'
                            )
                          : undefined
                    }
                  />
                }
              >
                <Box
                  component="span"
                  sx={{
                    position: 'absolute',
                    left: pct(c.frame),
                    top: band.top,
                    height: band.height,
                    width: 10,
                    ml: '-5px',
                    zIndex: 1,
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      position: 'absolute',
                      right: 7,
                      top: 1,
                      px: 0.375,
                      borderRadius: 0.75,
                      fontSize: 9.5,
                      fontWeight: 700,
                      lineHeight: '13px',
                      whiteSpace: 'nowrap',
                      ...numSx,
                      color: color ?? 'text.secondary',
                      bgcolor: alpha(theme.palette.contentDark.main, 0.85),
                    }}
                  >
                    {energyFigure(c.energy)}/{c.cost}
                  </Box>
                </Box>
              </Tooltip>
            )
          })}
      </Box>
    </Row>
  )
}

/** A member's Energy at the pointed (else the pinned) moment */
function EnergyValue({
  gauge,
  store,
  pin,
}: {
  gauge: EnergyGauge
  store: MomentStore
  pin: TimelinePin | undefined
}) {
  const frame = useMoment(store)?.frame ?? pin?.frame
  if (frame === undefined) return null
  const energy = energyAt(gauge, frame)
  return (
    <Box component="span" sx={{ ...valueSx, color: 'text.primary' }}>
      {energyFigure(energy)}/{gauge.capacity}
    </Box>
  )
}

/**
 * Beside the timeline's controls: Energy shown or not (`energyToggle`), a switch. Its icon turns
 * while Energy is worked out; its tooltip has each member's ER and how long the Bursts in view
 * waited for it.
 */
function EnergyToggle({
  sim,
  energy,
  members,
  on,
  onChange,
  untimed,
  short,
}: {
  sim: SimulationResult
  energy: TimelineEnergy | undefined
  members: CharacterKey[]
  on: boolean
  onChange: (on: boolean) => void
  untimed?: string
  /** A narrow screen: the icon and the switch alone (the word is its label) */
  short?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  // (a click shows here at once: the timelines follow it in a transition)
  const [pressed, setPressed] = useState(on)
  const [given, setGiven] = useState(on)
  if (on !== given) {
    setGiven(on)
    setPressed(on)
  }
  const [lit, setLit] = useState(false)
  if (untimed)
    return (
      <Tooltip
        arrow
        title={
          <TipCard
            title={t(
              'teamOpt.timeline.energyAverageTip',
              'ER from the rotation average'
            )}
            note={
              untimed === 'editedSources'
                ? t(
                    'teamOpt.timeline.energyAverageEdited',
                    'A source is typed by hand in the ER calculator, so Energy isn’t timed here.'
                  )
                : untimed === 'pendingCadence'
                  ? t(
                      'teamOpt.timeline.energyAverageCadence',
                      'An optional Burst’s cadence isn’t set yet, so Energy isn’t timed here.'
                    )
                  : t(
                      'teamOpt.timeline.energyAverageOther',
                      'The ER calculator can’t time this rotation, so Energy isn’t timed here.'
                    )
            }
          />
        }
      >
        <Box
          component="span"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.375,
            px: 1,
            minHeight: 26,
            flexShrink: 0,
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 650,
            whiteSpace: 'nowrap',
            color: 'text.secondary',
            border: `1px solid ${tokens.hairlineStrong}`,
            '& svg': { fontSize: 14 },
          }}
        >
          <EnerRechIcon />
          {t('teamOpt.timeline.energyAverage', 'Energy: average')}
        </Box>
      </Tooltip>
    )
  const ready = pressed && on && !!energy
  const waited = ready
    ? (sim.stallSpans ?? [])
        .filter((w) => w.energy)
        .reduce((n, w) => n + w.frames, 0)
    : 0
  const never =
    ready &&
    energy.never.some(
      (n) => n.frame >= sim.start && n.frame < sim.start + sim.frames
    )
  const label = t('teamOpt.timeline.energy', 'Energy')
  return (
    <SuspenseTooltip
      arrow
      title={
        !pressed ? (
          <TipCard
            title={t('teamOpt.timeline.energyShow', 'Show Energy')}
            note={t('teamOpt.timeline.energyShowNote', 'At each build’s ER')}
          />
        ) : !ready ? (
          <TipCard
            title={t(
              'teamOpt.timeline.energyWorkingTip',
              'Working out Energy…'
            )}
          />
        ) : (
          <TipCard
            title={t('teamOpt.timeline.buildEr', 'Build ER')}
            rows={members.map((k) => {
              const need = erShort(energy, k)
              return {
                key: k,
                label: <CharacterName characterKey={k} gender={gender} />,
                value: `${erFigure(energy.er[k])}%${need === undefined ? '' : ` / ${need}%`}`,
                color: need === undefined ? undefined : 'error.main',
              }
            })}
            note={
              never
                ? t(
                    'teamOpt.timeline.energyNever',
                    'A Burst never has the Energy'
                  )
                : waited
                  ? t('teamOpt.timeline.energyWaited', {
                      defaultValue: 'Waits {{seconds}} s for Energy',
                      seconds: seconds(waited),
                    })
                  : t('teamOpt.timeline.energyHide', 'Click to hide')
            }
          />
        )
      }
    >
      <ButtonBase
        aria-pressed={pressed}
        aria-label={short ? label : undefined}
        className={
          [pressed && 'on', pressed && !ready && 'working', lit && 'lit']
            .filter(Boolean)
            .join(' ') || undefined
        }
        onClick={() => {
          setPressed(!pressed)
          setLit(!pressed)
          onChange(!pressed)
        }}
        onAnimationEnd={(e) => {
          if (e.animationName === 'energyChipLit') setLit(false)
        }}
        sx={(theme) => ({
          gap: 0.625,
          pl: 0.875,
          pr: 0.75,
          minHeight: 26,
          [coarse]: { minHeight: 34, pl: 1.125, pr: 1 },
          flexShrink: 0,
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 650,
          whiteSpace: 'nowrap',
          color: 'text.secondary',
          border: `1px solid ${tokens.hairlineStrong}`,
          bgcolor: 'transparent',
          ...quickSx,
          ...focusSx,
          '&:hover': { bgcolor: tokens.hover },
          '&.on': {
            color: 'text.primary',
            borderColor: alpha(tokens.gold, 0.42),
            bgcolor: alpha(tokens.gold, 0.08),
          },
          '&.on:hover': { bgcolor: alpha(tokens.gold, 0.13) },
          '& .energy-icon': {
            display: 'inline-flex',
            transition: `transform .7s ${ease.spring}, color .2s`,
            '& svg': { fontSize: 14 },
          },
          '&.on .energy-icon': {
            transform: 'rotate(360deg)',
            color: tokens.gold,
          },
          '&.working .energy-icon svg': {
            animation: 'energyChipSpin .8s linear infinite',
          },
          '@keyframes energyChipSpin': { to: { transform: 'rotate(360deg)' } },
          '& .energy-switch': {
            position: 'relative',
            flexShrink: 0,
            width: 20,
            height: 11,
            borderRadius: 999,
            bgcolor: alpha(theme.palette.text.primary, 0.16),
            transition: 'background-color .2s',
            '&::after': {
              content: '""',
              position: 'absolute',
              top: 2,
              left: 2,
              width: 7,
              height: 7,
              borderRadius: '50%',
              bgcolor: theme.palette.text.secondary,
              transition: `transform .32s ${ease.spring}, background-color .2s`,
            },
          },
          '&.on .energy-switch': {
            bgcolor: tokens.gold,
            '&::after': {
              transform: 'translateX(9px)',
              bgcolor: theme.palette.contentDark.main,
            },
          },
          '&.lit': { animation: `energyChipLit .6s ${ease.silk}` },
          '@keyframes energyChipLit': {
            from: { boxShadow: `0 0 0 0 ${alpha(tokens.gold, 0.45)}` },
            to: { boxShadow: `0 0 0 7px ${alpha(tokens.gold, 0)}` },
          },
          [reducedMotion]: {
            '& .energy-icon, & .energy-switch, & .energy-switch::after': {
              transition: 'none',
            },
            '&.lit, &.working .energy-icon svg': { animation: 'none' },
          },
        })}
      >
        <Box component="span" className="energy-icon">
          <EnerRechIcon />
        </Box>
        {!short && label}
        <Box component="span" className="energy-switch" aria-hidden />
      </ButtonBase>
    </SuspenseTooltip>
  )
}

/* ---------- rows of the detailed view ---------- */

/** A row's name line above it, where the names column has room for avatars only */
const CAPTION = 15

/** A row under the lanes: its label (and its value at the pointed moment), then its plot */
function Row({
  label,
  value,
  height: given,
  indent,
  top,
  accent,
  children,
}: {
  label: ReactNode
  value?: ReactNode
  height?: number
  /** Under a member's lane: in line with its name */
  indent?: boolean
  /** A section of its own: a hairline above it */
  top?: boolean
  /** Part of a member's lane: its colour down the edge */
  accent?: string
  children: ReactNode
}) {
  const size = useContext(SizeContext)
  const height = given ?? size.track
  const edge = accent ? `inset 3px 0 0 ${accent}` : undefined
  // Avatars only beside the lanes: the row's name and value on a line of their own above it, kept
  // at the strip's left edge as it scrolls
  if (narrowNames(size) && label !== null)
    return (
      <Box
        sx={(theme) => ({
          borderTop: top
            ? `1px solid ${alpha(theme.palette.text.primary, 0.06)}`
            : undefined,
        })}
      >
        <Box sx={{ display: 'flex', height: CAPTION }}>
          <Box sx={[laneLabelSx, { boxShadow: edge }]} />
          <Box sx={{ flex: 1, mr: 1.5, minWidth: 0 }}>
            <Box
              sx={(theme) => ({
                position: 'sticky',
                left: 'calc(var(--timeline-names) + 6px)',
                zIndex: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                maxWidth: 'calc(100vw - var(--timeline-names) - 56px)',
                height: CAPTION,
                pr: 0.75,
                fontSize: 11,
                lineHeight: 1,
                color: 'text.secondary',
                whiteSpace: 'nowrap',
                bgcolor: theme.palette.contentDark.main,
                borderRadius: '0 4px 4px 0',
                '& > span': { fontSize: 11 },
              })}
            >
              <Box
                component="span"
                sx={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {label}
              </Box>
              {value}
            </Box>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'stretch', height }}>
          <Box sx={[laneLabelSx, { boxShadow: edge }]} />
          <Box sx={{ position: 'relative', flex: 1, mr: 1.5 }}>{children}</Box>
        </Box>
      </Box>
    )
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'stretch',
        height,
        borderTop: top
          ? `1px solid ${alpha(theme.palette.text.primary, 0.06)}`
          : undefined,
      })}
    >
      <Box
        sx={[
          laneLabelSx,
          {
            pl: indent ? (size === ROOMY ? 5.75 : 4.75) : 1.25,
            gap: 0.5,
            '& > span': { fontSize: size.label },
            boxShadow: edge,
          },
        ]}
      >
        <Typography
          noWrap
          component="span"
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: 11.5,
            color: 'text.secondary',
          }}
        >
          {label}
        </Typography>
        {value}
      </Box>
      <Box sx={{ position: 'relative', flex: 1, mr: 1.5 }}>{children}</Box>
    </Box>
  )
}

const valueSx = {
  flexShrink: 0,
  maxWidth: 96,
  fontSize: 11.5,
  fontWeight: 650,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  ...numSx,
} as const

/** What a track's name and states are, from its sheet */
/** What a track's name and states are, from its sheet (`internal`: its sheet does not show it) */
function trackInfo(track: TimelineTrack, teamData: TeamData | undefined) {
  if (track.resource)
    return {
      label: track.resource.name as ReactNode,
      title: track.resource.about,
      condition: track.resource.name,
      source: track.resource.about,
      internal: false,
    }
  const fallback = track.path[track.path.length - 1] as ReactNode
  if (!teamData) return { label: fallback, internal: false }
  const info = describeTimed(
    { owner: track.owner, path: track.path },
    track.segments[0].value,
    teamData
  )
  // a weapon's or set's effect: named by the item (its condition in the tooltip), as the effect's
  // own name ("After hitting an opponent with a Skill") does not say whose it is; a resonance by its
  // element ("Geo Resonance": "Enduring Rock" in the tooltip)
  const resonance = !!resonanceElement(track.path)
  const item =
    track.group === 'gear' || resonance ? itemLabel(track) : undefined
  // (a conditional the members' sheets do not list)
  const unlisted = info.name === track.path.join(' · ')
  return {
    label: item ?? info.label ?? info.name ?? fallback,
    title: item
      ? unlisted
        ? undefined
        : (info.label ?? info.name)
      : info.title,
    states: info.states,
    /** It buffs the whole team, not only its owner */
    teamBuff: info.teamBuff,
    /** The member's talent it is in (`skill`, `passive1`…): its short name */
    talent: info.talent,
    /** Its condition ("Character inside a Polestar Field"): the short name's tooltip */
    condition: item
      ? unlisted
        ? undefined
        : (info.label ?? info.name)
      : (info.label ?? info.name),
    /** The talent or team effect it is in, by its name ("Scouring Anchor", "Enduring Rock") */
    source: item && !resonance ? undefined : info.title,
    // (an unlisted conditional is the simulation's own bookkeeping, except a weapon's or set's
    // effect: a KQM build's item that the member's own build does not have, still shown)
    internal:
      unlisted && !(item && !track.path.some((part) => part.startsWith('_'))),
  }
}
type TrackInfo = ReturnType<typeof trackInfo>
function useTrackInfo(track: TimelineTrack, teamData: TeamData | undefined) {
  return useMemo(() => trackInfo(track, teamData), [track, teamData])
}
const stateName = (info: TrackInfo, value: string): ReactNode =>
  info.states?.find((s: { value: string }) => s.value === value)?.name ||
  (/^[a-z]/.test(value) ? value[0].toUpperCase() + value.slice(1) : value)

type TrackProps = {
  /** The member whose lane they are under (their colour) */
  characterKey?: CharacterKey
  color?: string
  teamData: TeamData | undefined
  store: MomentStore
  pin: TimelinePin | undefined
  pct: (frame: number) => string
  span: (from: number, to: number) => string
}

/**
 * What the simulation follows for a member (or the team): its stacks and resources, each a small
 * area chart, then its buffs in one slim band (a line each while it is up) that opens into a row
 * a buff
 */
function TrackGroup({
  tracks,
  ...props
}: TrackProps & { tracks: TimelineTrack[] }) {
  const theme = useTheme()
  const colorOf = useLaneColor()
  const { t } = useTranslation('page_team')
  const TRACK = useContext(SizeContext).track
  const steps = tracks.filter((x) => x.kind === 'steps')
  // (the ones that are simply on all rotation are in the moment's panel, not drawn; a weapon's or
  // set's effect is drawn all the same, as the gear it is on)
  const buffs = tracks.filter(
    (x) => x.kind === 'ribbon' && (!x.constant || x.group === 'gear')
  )
  if (!steps.length && !buffs.length) return null
  const { characterKey, color, pct, span, store, pin } = props
  const tint = (theme: Theme, track: TimelineTrack) =>
    track.group === 'gear'
      ? tokens.gold
      : (color ?? (characterKey ? colorOf(theme, characterKey) : tokens.gold))
  return (
    <Box sx={{ pb: 0.5 }}>
      {steps.map((track) => (
        <TrackRow key={track.key} track={track} {...props} />
      ))}
      {!!buffs.length && (
        <Row
          indent={!!characterKey}
          accent={characterKey && colorOf(theme, characterKey)}
          height={Math.max(TRACK, buffs.length * 5 + 9)}
          label={
            // (its lines named, top to bottom: hover the label)
            <SuspenseTooltip
              arrow
              placement="right-start"
              title={
                <Box sx={{ display: 'grid', gap: 0.5, py: 0.25 }}>
                  {buffs.map((track) => (
                    <BuffLegendLine
                      key={track.key}
                      track={track}
                      teamData={props.teamData}
                      tint={(theme) => tint(theme, track)}
                    />
                  ))}
                </Box>
              }
            >
              <Box
                component="span"
                sx={{
                  cursor: 'help',
                  textDecoration: 'underline dotted',
                  textUnderlineOffset: '3px',
                  textDecorationColor: 'rgba(236, 229, 216, 0.35)',
                }}
              >
                {t('teamOpt.timeline.buffsRow', 'Buffs')}
              </Box>
            </SuspenseTooltip>
          }
          value={<BuffsUp tracks={buffs} store={store} pin={pin} />}
        >
          {buffs.map((track, i) =>
            track.segments.map((seg) => (
              <Box
                key={`${track.key}${seg.start}`}
                sx={(theme) => ({
                  position: 'absolute',
                  top: 5 + i * 5,
                  height: 3,
                  left: pct(seg.start),
                  width: span(seg.start, seg.end),
                  borderRadius: 999,
                  bgcolor: alpha(tint(theme, track), 0.7),
                })}
              />
            ))
          )}
        </Row>
      )}
    </Box>
  )
}

/** A buff's line in the Buffs row's legend: its colour, its name */
function BuffLegendLine({
  track,
  teamData,
  tint,
}: {
  track: TimelineTrack
  teamData: TeamData | undefined
  tint: (theme: Theme) => string
}) {
  const info = useTrackInfo(track, teamData)
  // (its state when it has one, as the moment's chips name it: Viridescent Venerer Electro)
  const states = [
    ...new Set(track.segments.map((x) => x.value).filter((v) => v !== 'on')),
  ]
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Box
        sx={(theme) => ({
          width: 18,
          height: 3,
          flexShrink: 0,
          borderRadius: 999,
          bgcolor: alpha(tint(theme), 0.85),
        })}
      />
      <Box component="span" sx={{ fontSize: 12.5 }}>
        <Suspense fallback="…">{info.label}</Suspense>
        {states.length === 1 && (
          <Box component="span" sx={{ fontWeight: 650, ml: 0.5 }}>
            <Suspense fallback={String(states[0])}>
              {stateName(info, states[0])}
            </Suspense>
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** How many of a member's buffs are up at the pointed (else the pinned) moment */
function BuffsUp({
  tracks,
  store,
  pin,
}: {
  tracks: TimelineTrack[]
  store: MomentStore
  pin: TimelinePin | undefined
}) {
  const { t } = useTranslation('page_team')
  const frame = useMoment(store)?.frame ?? pin?.frame
  if (frame === undefined) return null
  const up = tracks.filter((x) => trackValueAt(x, frame)).length
  return (
    <Box
      component="span"
      sx={{ ...valueSx, color: up ? 'text.primary' : 'text.disabled' }}
    >
      {t('teamOpt.timeline.upOf', {
        defaultValue: '{{count}} of {{total}}',
        count: up,
        total: tracks.length,
      })}
    </Box>
  )
}

/**
 * A resource or stack count over the rotation (a soft area, as tall as its count), or a buff (a
 * slim line while it is up)
 */
function TrackRow({
  track,
  characterKey,
  color,
  teamData,
  store,
  pin,
  pct,
  span,
}: TrackProps & { track: TimelineTrack }) {
  const theme = useTheme()
  const colorOf = useLaneColor()
  const info = useTrackInfo(track, teamData)
  const TRACK = useContext(SizeContext).track
  const tint = (theme: Theme) =>
    track.group === 'gear'
      ? tokens.gold
      : (color ?? (characterKey ? colorOf(theme, characterKey) : tokens.gold))
  return (
    <Row
      indent={!!characterKey}
      accent={characterKey && colorOf(theme, characterKey)}
      height={track.kind === 'steps' ? TRACK + 4 : TRACK}
      label={
        <Tooltip
          arrow
          placement="top-start"
          enterDelay={500}
          title={
            <Suspense fallback="">
              {info.label}
              {info.title && <Box sx={{ opacity: 0.7 }}>{info.title}</Box>}
            </Suspense>
          }
        >
          <span>
            <Suspense fallback="…">{info.label}</Suspense>
          </span>
        </Tooltip>
      }
      value={<TrackValue track={track} info={info} store={store} pin={pin} />}
    >
      {track.segments.map((seg) =>
        track.kind === 'steps' ? (
          <Box
            key={seg.start}
            sx={(theme) => ({
              position: 'absolute',
              bottom: 2,
              left: pct(seg.start),
              width: span(seg.start, seg.end),
              height: 2 + (TRACK - 4) * (+seg.value / track.max),
              background: alpha(tint(theme), 0.2), // juanlab: piatto
              borderTop: `1.5px solid ${alpha(tint(theme), 0.95)}`,
              containerType: 'inline-size',
              overflow: 'hidden',
            })}
          >
            <Box
              component="span"
              sx={{
                position: 'absolute',
                top: 0,
                left: 3,
                fontSize: 9.5,
                fontWeight: 650,
                lineHeight: '11px',
                color: 'text.primary',
                opacity: 0.85,
                ...numSx,
                // (hidden where the step is narrower than its label: "92.4%" needs more than "3")
                [`@container (max-width: ${labelWidth(seg.text ?? seg.value)}px)`]:
                  { display: 'none' },
              }}
            >
              {+seg.value / track.max > 0.55 ? (seg.text ?? seg.value) : ''}
            </Box>
          </Box>
        ) : (
          <Box
            key={seg.start}
            sx={(theme) => ({
              position: 'absolute',
              top: TRACK / 2 - 2,
              height: 4,
              left: pct(seg.start),
              width: span(seg.start, seg.end),
              borderRadius: 999,
              bgcolor: alpha(tint(theme), track.constant ? 0.3 : 0.75),
            })}
          />
        )
      )}
    </Row>
  )
}

/** A track's value at the pointed (else the pinned) moment */
function TrackValue({
  track,
  info,
  store,
  pin,
}: {
  track: TimelineTrack
  info: TrackInfo
  store: MomentStore
  pin: TimelinePin | undefined
}) {
  const { t } = useTranslation('page_team')
  const frame = useMoment(store)?.frame ?? pin?.frame
  if (frame === undefined) return null
  const value = trackValueAt(track, frame)
  return (
    <Box
      component="span"
      sx={{ ...valueSx, color: value ? 'text.primary' : 'text.disabled' }}
    >
      {!value ? (
        '–'
      ) : track.kind === 'steps' ? (
        trackTextAt(track, frame)
      ) : value === 'on' ? (
        t('teamOpt.timeline.on', 'on')
      ) : (
        <Suspense fallback={value}>{stateName(info, value)}</Suspense>
      )}
    </Box>
  )
}

/** The width a step's label needs (9.5px tabular figures), at least 15px */
const labelWidth = (label: string) =>
  Math.max(15, Math.ceil(label.length * 6.2) + 4)

/** The reactions at the moment (the hits within reach of it): their names, in their colours */
function ReactionValue({
  store,
  pin,
  hits,
}: {
  store: MomentStore
  pin: TimelinePin | undefined
  hits: readonly SimHit[]
}) {
  const { t } = useTranslation('page_team')
  const frame = useMoment(store)?.frame ?? pin?.frame
  if (frame === undefined) return null
  const near = new Map<string, NonNullable<ReturnType<typeof hitReaction>>>()
  for (const h of hits) {
    if (Math.abs(h.t - frame) > 6) continue
    const reaction = hitReaction(h)
    if (reaction) near.set(reaction.key, reaction)
  }
  return (
    <Box component="span" sx={valueSx}>
      {near.size ? (
        [...near.values()].map((reaction, i) => (
          <Box
            key={reaction.key}
            component="span"
            sx={(theme) => ({ color: reactionColor(theme.palette, reaction) })}
          >
            {i ? ' ' : ''}
            {reactionName(t, reaction)}
          </Box>
        ))
      ) : (
        <Box component="span" sx={{ color: 'text.disabled' }}>
          –
        </Box>
      )}
    </Box>
  )
}

function AuraValue({
  store,
  pin,
  sim,
}: {
  store: MomentStore
  pin: TimelinePin | undefined
  sim: SimulationResult
}) {
  const frame = useMoment(store)?.frame ?? pin?.frame
  if (frame === undefined) return null
  const auras = aurasAt(sim, frame)
  return (
    <Box component="span" sx={valueSx}>
      {auras.length ? (
        auras.map((aura, i) => (
          <Box
            key={aura}
            component="span"
            sx={(theme) => ({ color: auraColor(theme, aura) })}
          >
            {i ? ' ' : ''}
            {AURA_NAME[aura]}
          </Box>
        ))
      ) : (
        <Box component="span" sx={{ color: 'text.disabled' }}>
          –
        </Box>
      )}
    </Box>
  )
}

const damageUntil = (
  cumulative: { t: number; total: number }[],
  frame: number
) => {
  let sum = 0
  for (const c of cumulative) {
    if (c.t > frame) break
    sum = c.total
  }
  return sum
}

function DamageValue({
  store,
  pin,
  cumulative,
  total,
}: {
  store: MomentStore
  pin: TimelinePin | undefined
  cumulative: { t: number; total: number }[]
  total: number
}) {
  const frame = useMoment(store)?.frame ?? pin?.frame
  return (
    <Box component="span" sx={{ ...valueSx, color: 'text.primary' }}>
      {formatDamage(
        frame === undefined ? total : damageUntil(cumulative, frame)
      )}
    </Box>
  )
}

/* ---------- how to open a hit or block ---------- */

const openLearnedKey = 'timeline_open_learned'
let openLearned: boolean | undefined
/** Whether a double click (or tap) has opened a hit or block on this device */
const readOpenLearned = () => {
  if (openLearned === undefined)
    try {
      openLearned = localStorage.getItem(openLearnedKey) === '1'
    } catch {
      openLearned = false
    }
  return openLearned
}
const learnOpen = () => {
  if (readOpenLearned()) return
  openLearned = true
  try {
    localStorage.setItem(openLearnedKey, '1')
  } catch {
    // (kept for this visit only)
  }
}
/** The hint at most this often a visit, even before a double click */
const OPEN_HINTS_PER_VISIT = 3
let openHintsShown = 0
/** How long the hint stays (ms) */
const OPEN_HINT_MS = 2200

interface OpenHintAt {
  /** Where the click was, in the strip (px) */
  x: number
  y: number
  /** The strip's width: the note kept inside it */
  width: number
  id: number
}

/**
 * At a single click on a hit or block, until a double click has opened one: two rings where it was
 * clicked, a double click's, and a note above them (below near the top) saying how to open it
 */
function OpenHint({ at, touch }: { at: OpenHintAt; touch: boolean }) {
  const { t } = useTranslation('page_team')
  const below = at.y < 52
  const dx = Math.min(Math.max(at.x, 100), at.width - 100) - at.x
  const y = below ? '14px' : 'calc(-100% - 14px)'
  const from = below ? '6px' : 'calc(-100% - 6px)'
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        left: at.x,
        top: at.y,
        width: 0,
        height: 0,
        zIndex: 8,
        pointerEvents: 'none',
        '& .ring': {
          position: 'absolute',
          left: 0,
          top: 0,
          width: 26,
          height: 26,
          borderRadius: '50%',
          border: `1.5px solid ${alpha(tokens.gold, 0.85)}`,
          animation: `openHintRing .55s ${ease.silk} both`,
        },
        '& .ring + .ring': { animationDelay: '.17s' },
        '@keyframes openHintRing': {
          from: { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0.8 },
          to: { transform: 'translate(-50%, -50%) scale(1.5)', opacity: 0 },
        },
        '& .note': {
          position: 'absolute',
          left: 0,
          top: 0,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.625,
          px: 1.125,
          py: 0.5,
          borderRadius: 999,
          whiteSpace: 'nowrap',
          fontSize: 12,
          fontWeight: 600,
          color: 'text.primary',
          bgcolor: tokens.raised,
          border: `1px solid ${tokens.hairlineStrong}`,
          boxShadow: '0 8px 24px rgba(0, 0, 0, .38)',
          transform: `translate(calc(-50% + ${dx}px), ${y})`,
          animation: `${below ? 'openHintNoteDown' : 'openHintNoteUp'} ${OPEN_HINT_MS}ms ${ease.silk} both`,
          '& svg': { fontSize: 15, color: tokens.gold },
        },
        [`@keyframes ${below ? 'openHintNoteDown' : 'openHintNoteUp'}`]: {
          '0%': {
            opacity: 0,
            transform: `translate(calc(-50% + ${dx}px), ${from}) scale(.94)`,
          },
          '14%, 84%': {
            opacity: 1,
            transform: `translate(calc(-50% + ${dx}px), ${y}) scale(1)`,
          },
          '100%': {
            opacity: 0,
            transform: `translate(calc(-50% + ${dx}px), ${y}) scale(1)`,
          },
        },
        [reducedMotion]: {
          '& .ring': { display: 'none' },
          '& .note': { animation: 'none' },
        },
      }}
    >
      <span className="ring" />
      <span className="ring" />
      <span className="note">
        {touch ? <TouchAppRoundedIcon /> : <MouseRoundedIcon />}
        {touch
          ? t('teamOpt.timeline.openHintBubbleTouch', 'Double-tap for details')
          : t('teamOpt.timeline.openHintBubble', 'Double-click for details')}
      </span>
    </Box>
  )
}

/* ---------- the moment's readout ---------- */

const readoutLabelSx = {
  fontSize: 11.5,
  color: 'text.secondary',
  whiteSpace: 'nowrap',
} as const

/** The readout's DPS so far is over at least this long (seconds): the first hits read as no spike */
const SO_FAR_MIN_SECONDS = 1

/**
 * Beside the controls, the pointed (else the pinned) moment: its time, the pointed member's
 * Energy, the hit there with its damage and the element it applies, and the damage per second
 * from the start up to it. In the detailed window (`brief`), the Energy and the damage up to the moment
 * (its panel shows the rest). A stretch dragged across: its damage per second instead.
 */
function Readout({
  store,
  stretchStore,
  rotationMarks,
  measured,
  hits,
  touch,
  pin,
  sim,
  members,
  teamData,
  hitAt,
  damage,
  cumulative,
  total,
  brief,
  energy,
  narrow,
}: {
  store: MomentStore
  stretchStore: StretchStore
  /** With several rotations shown, where each starts: a stretch over whole ones names them */
  rotationMarks: readonly RotationMark[]
  /** The counted play the DPS figures measure (absent: the hits shown) */
  measured?: MeasuredStrip
  /** The rotation's damaging hits (`damagingHits`): a stretch's damage */
  hits: readonly SimHit[]
  /** A touch screen: a stretch is held, then dragged */
  touch: boolean
  /** Each member's Energy: the pointed lane's member's */
  energy?: TimelineEnergy
  /** A narrow screen: a line of its own under the controls */
  narrow?: boolean
  /** The detailed window: the pointed member's Energy and the damage so far */
  brief?: boolean
  /** Where the playhead rests (shown when pointing at nothing) */
  pin: TimelinePin | undefined
  sim: SimulationResult
  /** The lanes' members, in order: each one's Energy then */
  members: readonly CharacterKey[]
  teamData: TeamData | undefined
  hitAt: (moment: Moment) => SimHit | undefined
  damage?: (hit: SimHit) => number | undefined
  cumulative: { t: number; total: number }[]
  total: number
}) {
  const colorOf = useLaneColor()
  const { t } = useTranslation('page_team')
  const pointed = useMoment(store)
  const stretch = useStretch(stretchStore)
  const moment = pointed ?? (pin ? { frame: pin.frame } : undefined)
  // (as tall as the controls: the timeline under it never moves; a narrow screen: a whole line
  // under the controls, never squeezed beside them)
  const lineSx = {
    display: 'flex',
    alignItems: 'center',
    columnGap: narrow ? 1 : 1.5,
    minWidth: 0,
    flex: 1,
    height: 28,
    overflow: 'hidden',
    ...(narrow && { flexBasis: '100%' }),
  }
  if (stretch && damage && total > 0)
    return (
      <StretchReadout
        stretch={stretch}
        rotationMarks={rotationMarks}
        measured={measured}
        sim={sim}
        hits={hits}
        damage={damage}
        total={total}
        members={members}
        narrow={narrow}
        lineSx={lineSx}
        onClear={() => stretchStore.set(undefined)}
      />
    )
  if (!moment)
    return (
      <Box sx={lineSx}>
        {!!damage && total > 0 && (
          <Typography noWrap sx={{ ...readoutLabelSx, color: 'text.disabled' }}>
            {touch
              ? narrow
                ? t(
                    'teamOpt.timeline.stretchHintTouchShort',
                    'Hold, then drag: the DPS of a stretch'
                  )
                : t(
                    'teamOpt.timeline.stretchHintTouch',
                    'Hold, then drag across the timeline for the DPS of any stretch'
                  )
              : narrow
                ? t(
                    'teamOpt.timeline.stretchHintShort',
                    'Drag across: the DPS of a stretch'
                  )
                : t(
                    'teamOpt.timeline.stretchHint',
                    'Drag across the timeline for the DPS of any stretch'
                  )}
          </Typography>
        )}
      </Box>
    )
  const hit = pointed ? hitAt(pointed) : pin?.hit
  const frame = hit && pointed ? hit.t : moment.frame
  const lane = pointed ? pointed.lane : pin?.lane
  const gauge = lane && energy?.gauges[lane]
  const laneEnergy = lane && gauge && (
    <EnergyReadout characterKey={lane} gauge={gauge} frame={frame} />
  )
  // (each member's Energy then, the one pointed at or clicked on standing out; a narrow screen:
  // that one's alone)
  const gauges = energy
    ? members.flatMap((k) => {
        const g = energy.gauges[k]
        return g ? [{ characterKey: k, gauge: g }] : []
      })
    : []
  const allEnergy = !narrow && gauges.length > 0 && (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
      {gauges.map((g) => (
        <EnergyReadout
          key={g.characterKey}
          characterKey={g.characterKey}
          gauge={g.gauge}
          frame={frame}
          dim={!!lane && g.characterKey !== lane}
        />
      ))}
    </Box>
  )
  const figures = !!damage && total > 0
  if (brief)
    return (
      <Box sx={lineSx}>
        {laneEnergy}
        <Box sx={{ flexGrow: 1 }} />
        {figures && (
          <Typography
            noWrap
            sx={{ ...readoutLabelSx, ...numSx, flexShrink: 0 }}
          >
            {t('teamOpt.timeline.soFar', {
              defaultValue: '{{damage}} so far · {{percent}}%',
              damage: formatDamage(damageUntil(cumulative, frame)),
              percent: Math.round(
                (damageUntil(cumulative, frame) / total) * 100
              ),
            })}
          </Typography>
        )}
      </Box>
    )
  const d = hit && damage?.(hit)
  const element = hit && appliedElement(sim, hit)
  // (the damage from the start up to the moment, per second of it: of the counted play, as its
  // result counts it, else of the hits shown, a warm-up's before the counted rotations)
  const point = figures ? measured?.pointAt(frame) : undefined
  const counted =
    measured &&
    point &&
    measuredRange(
      measured.play,
      { rotation: 0, through: 0 },
      point,
      measured.fold
    )
  const played = frame - sim.start
  const soFar = counted
    ? counted.total / Math.max(SO_FAR_MIN_SECONDS, counted.frames / FPS)
    : figures && played > 0
      ? damageUntil(cumulative, frame) /
        Math.max(SO_FAR_MIN_SECONDS, played / FPS)
      : undefined
  const warmUp = !!measured && !point
  return (
    <Box aria-live="off" sx={lineSx}>
      <Typography
        sx={{
          fontSize: 14,
          fontWeight: 650,
          flexShrink: 0,
          whiteSpace: 'nowrap',
          color: pointed ? 'text.primary' : 'primary.main',
          ...numSx,
        }}
      >
        {seconds(frame - sim.start)} s
      </Typography>
      {allEnergy || laneEnergy}
      {hit && (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              minWidth: 0,
            }}
          >
            <Box
              sx={(theme) => ({
                width: 8,
                height: 8,
                borderRadius: 999,
                flexShrink: 0,
                bgcolor: colorOf(theme, hit.characterKey),
              })}
            />
            <Typography
              noWrap
              sx={{
                fontSize: 12.5,
                fontWeight: 600,
                minWidth: 0,
                color: (theme) =>
                  hitColor(theme, teamData?.[hit.characterKey]?.target, hit),
              }}
            >
              <HitLabel
                label={hit.label}
                data={teamData?.[hit.characterKey]?.target}
                path={hit.path}
              />
            </Typography>
            <ReactionTag hit={hit} />
          </Box>
          {d !== undefined && (
            <Typography
              sx={{ fontSize: 12.5, fontWeight: 650, flexShrink: 0, ...numSx }}
            >
              {formatDamage(d, true)}
            </Typography>
          )}
          {element && (
            <Box component="span" sx={{ display: 'inline-flex', ml: 0.75 }}>
              <AppliedElement element={element} short={narrow} />
            </Box>
          )}
        </Box>
      )}
      <Box sx={{ flexGrow: 1 }} />
      {soFar !== undefined && (
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: 0.5,
            flexShrink: 0,
            ...numSx,
          }}
        >
          <Box
            component="span"
            sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary' }}
          >
            {formatDamage(soFar)}
          </Box>
          <Box component="span" sx={readoutLabelSx}>
            {warmUp
              ? t('teamOpt.timeline.dpsSoFarWarmUp', 'DPS so far · not counted')
              : t('teamOpt.timeline.dpsSoFar', 'DPS so far')}
          </Box>
        </Box>
      )}
    </Box>
  )
}

/** The stretch dragged across, shaded through every row */
function StretchBand({
  store,
  start,
  length,
  top,
}: {
  store: StretchStore
  start: number
  length: number
  top: number
}) {
  const stretch = useStretch(store)
  if (!stretch) return null
  const at = (frame: number) =>
    Math.min(100, Math.max(0, ((frame - start) / length) * 100))
  const left = at(stretch.from)
  // (an edge caught on a rotation's line: drawn firmly on it, the catch seen)
  const edge = (frame: number, snap: boolean | undefined) => (
    <Box
      sx={{
        position: 'absolute',
        top,
        bottom: 4,
        left: `${at(frame)}%`,
        width: snap ? '2px' : '1px',
        transform: 'translateX(-50%)',
        bgcolor: snap ? tokens.gold : alpha(tokens.gold, 0.75),
      }}
    />
  )
  return (
    <Box aria-hidden>
      <Box
        sx={{
          position: 'absolute',
          top,
          bottom: 4,
          left: `${left}%`,
          width: `max(1px, ${at(stretch.to) - left}%)`,
          bgcolor: alpha(tokens.gold, 0.1),
        }}
      />
      {edge(stretch.from, stretch.fromSnap)}
      {edge(stretch.to, stretch.toSnap)}
    </Box>
  )
}

/**
 * The stretch dragged across: from when to when and how long, each member's damage per second in
 * it, the team's, and its damage with its share of the whole
 */
function StretchReadout({
  stretch,
  rotationMarks,
  measured,
  sim,
  hits,
  damage,
  total,
  members,
  narrow,
  lineSx,
  onClear,
}: {
  stretch: Stretch
  rotationMarks: readonly RotationMark[]
  measured?: MeasuredStrip
  sim: SimulationResult
  hits: readonly SimHit[]
  damage: (hit: SimHit) => number | undefined
  total: number
  members: readonly CharacterKey[]
  narrow?: boolean
  lineSx: object
  onClear: () => void
}) {
  const { t } = useTranslation('page_team')
  // (of the counted play, as its result counts it, unless the stretch starts in a warm-up shown)
  const s = useMemo(() => {
    const a = measured?.pointAt(stretch.from)
    const b = measured?.pointAt(stretch.to)
    if (measured && a && b) {
      const m = measuredRange(measured.play, a, b, measured.fold)
      const seconds = Math.max(1, m.frames) / FPS
      return { ...m, seconds, dps: m.total / seconds }
    }
    const shown = stretchDamage(hits, damage, stretch.from, stretch.to)
    return { ...shown, share: shown.total / total }
  }, [measured, hits, damage, stretch.from, stretch.to, total])
  const covered =
    stretch.fromSnap && stretch.toSnap
      ? coveredRotations(
          rotationMarks,
          stretch.from,
          stretch.to,
          sim.start + Math.max(1, sim.frames)
        )
      : undefined
  return (
    <Box aria-live="off" sx={lineSx}>
      <Typography
        sx={{
          fontSize: 14,
          fontWeight: 650,
          flexShrink: 0,
          whiteSpace: 'nowrap',
          color: tokens.gold,
          ...numSx,
        }}
      >
        {!covered
          ? `${seconds(stretch.from - sim.start)}–${seconds(stretch.to - sim.start)} s`
          : covered.first === covered.last
            ? covered.first === 'opener'
              ? t('teamOpt.timeline.stretchOpener', 'Opener')
              : t('teamOpt.timeline.stretchRotation', {
                  defaultValue: 'Rotation {{n}}',
                  n: covered.first,
                })
            : covered.first === 'opener'
              ? t('teamOpt.timeline.stretchOpenerTo', {
                  defaultValue: 'Opener to rotation {{to}}',
                  to: covered.last,
                })
              : t('teamOpt.timeline.stretchRotations', {
                  defaultValue: 'Rotations {{from}}–{{to}}',
                  from: covered.first,
                  to: covered.last,
                })}
      </Typography>
      <Typography sx={{ ...readoutLabelSx, flexShrink: 0, ...numSx }}>
        {t('teamOpt.timeline.stretchLength', {
          defaultValue: '{{seconds}} s',
          seconds: seconds(stretch.to - stretch.from),
        })}
      </Typography>
      {!narrow && (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {members.map((k) => {
            const d = s.members.get(k) ?? 0
            return (
              <Box
                key={k}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  flexShrink: 0,
                  opacity: d > 0 ? 1 : 0.45,
                }}
              >
                <MemberAvatar characterKey={k} size={18} />
                <Typography
                  component="span"
                  sx={{ fontSize: 12.5, fontWeight: 650, ...numSx }}
                >
                  {formatDamage(d / s.seconds)}
                </Typography>
              </Box>
            )
          })}
        </Box>
      )}
      <Box sx={{ flexGrow: 1 }} />
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: 0.5,
          flexShrink: 0,
          ...numSx,
        }}
      >
        <Box
          component="span"
          sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary' }}
        >
          {formatDamage(s.dps)}
        </Box>
        <Box component="span" sx={readoutLabelSx}>
          {narrow
            ? t('teamOpt.timeline.stretchDpsShort', 'DPS')
            : t('teamOpt.timeline.stretchDps', {
                defaultValue: 'DPS · {{damage}} · {{percent}}% of the damage',
                damage: formatDamage(s.total),
                percent: Math.round(s.share * 100),
              })}
        </Box>
      </Box>
      <ButtonBase
        onClick={onClear}
        aria-label={t('teamOpt.timeline.stretchClear', 'Clear the stretch')}
        sx={{
          width: 22,
          height: 22,
          [coarse]: { width: 32, height: 32 },
          flexShrink: 0,
          borderRadius: 999,
          color: 'text.secondary',
          ...quickSx,
          ...focusSx,
          '&:hover': { bgcolor: tokens.hover, color: 'text.primary' },
          '& svg': { fontSize: 15 },
        }}
      >
        <CloseRoundedIcon />
      </ButtonBase>
    </Box>
  )
}

/** The pointed member's Energy then, out of its full gauge */
function EnergyReadout({
  characterKey,
  gauge,
  frame,
  dim,
}: {
  characterKey: CharacterKey
  gauge: EnergyGauge
  frame: number
  /** Another member is the one pointed at: this one recedes */
  dim?: boolean
}) {
  const colorOf = useLaneColor()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        flexShrink: 0,
        opacity: dim ? 0.5 : 1,
        transition: 'opacity .15s',
      }}
    >
      <MemberAvatar characterKey={characterKey} size={18} />
      <Box
        sx={(theme) => {
          const color = colorOf(theme, characterKey)
          return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.25,
            px: 0.75,
            height: 22,
            borderRadius: 999,
            fontSize: 12.5,
            fontWeight: 700,
            ...numSx,
            color,
            bgcolor: alpha(color, 0.12),
            boxShadow: `inset 0 0 0 1px ${alpha(color, 0.3)}`,
            '& svg': { fontSize: 13 },
          }
        }}
      >
        <EnerRechIcon />
        {energyFigure(energyAt(gauge, frame))}
        <Box component="span" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          /{gauge.capacity}
        </Box>
      </Box>
    </Box>
  )
}

/* ---------- the moment's panel ---------- */

/** One stat of a member at a moment, as its panel lists it */
export interface MomentStat {
  key: string
  name: ReactNode
  value: string
  variant?: string
}

/**
 * Everything at one moment (the pinned one, else the one pointed at), a card a member: its stats
 * then, its stacks and resources as meters, the buffs up then (each with the time it has left)
 * and the ones that are on all rotation; above them the hit picked there, the enemy's auras and
 * the team's own stacks
 */
function MomentPanel({
  frame,
  hit,
  roomy,
  members,
  sim,
  tracks,
  teamData,
  stats,
  effects,
  damage,
  children,
}: {
  /** In the detailed window: more room in each card */
  roomy?: boolean
  frame: number
  hit: SimHit | undefined
  members: CharacterKey[]
  sim: SimulationResult
  tracks: TimelineTrack[]
  teamData: TeamData | undefined
  stats?: Partial<Record<CharacterKey, MomentStat[]>>
  effects?: MomentEffects
  damage?: (hit: SimHit) => number | undefined
  children?: ReactNode
}) {
  const colorOf = useLaneColor()
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const onField = hit?.onField ?? onFieldAt(sim, frame)
  const auras = aurasAt(sim, frame)
  const team = tracks.filter((x) => x.owner === 'team')
  const teamSteps = team.filter((x) => x.kind === 'steps')
  const teamBuffs = team.filter((x) => x.kind === 'ribbon')
  const teamUp = teamBuffs.filter((x) => trackValueAt(x, frame)).length
  const d = hit && damage?.(hit)
  const pad = roomy ? 2 : 1.5
  return (
    <Box
      sx={(theme) => ({
        borderRadius: 2.5,
        border: `1px solid ${theme.palette.divider}`,
        bgcolor: tokens.inset,
        overflow: 'hidden',
        transition: 'border-color .16s',
      })}
    >
      {/* the moment: its time, the hit there, the enemy */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 2,
          rowGap: 0.75,
          px: pad,
          py: 1,
          borderBottom: `1px solid ${tokens.hairline}`,
        }}
      >
        <Typography
          sx={{
            fontSize: 18,
            fontWeight: 650,
            letterSpacing: '-0.01em',
            minWidth: 72,
            color: 'text.primary',
            ...numSx,
          }}
        >
          {seconds(frame - sim.start)}
          <Box
            component="span"
            sx={{ fontSize: 12, fontWeight: 500, ml: 0.375 }}
          >
            s
          </Box>
        </Typography>
        {hit && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              minWidth: 0,
            }}
          >
            <MemberAvatar characterKey={hit.characterKey} size={22} />
            <Typography
              noWrap
              sx={{ fontSize: 13.5, fontWeight: 650, minWidth: 0 }}
            >
              <HitLabel
                label={hit.label}
                data={teamData?.[hit.characterKey]?.target}
                path={hit.path}
              />
            </Typography>
            <ReactionTag hit={hit} />
            {d !== undefined && (
              <Typography sx={{ fontSize: 13.5, fontWeight: 650, ...numSx }}>
                {formatDamage(d, true)}
              </Typography>
            )}
          </Box>
        )}
        {!!sim.auras && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box component="span" sx={readoutLabelSx}>
              {t('teamOpt.timeline.enemyShort', 'Enemy')}
            </Box>
            {auras.length ? (
              <AuraChips auras={auras} />
            ) : (
              <Box component="span" sx={{ ...readoutLabelSx, opacity: 0.6 }}>
                {t('teamOpt.timeline.noAura', 'no aura')}
              </Box>
            )}
          </Box>
        )}
      </Box>
      {/* the team's own stacks and buffs (a resonance, the Polestar Field…): a section of its own */}
      {(teamSteps.length > 0 || teamUp > 0) && (
        <Box
          sx={{
            px: pad,
            py: 1.25,
            display: 'flex',
            flexDirection: 'column',
            gap: 0.75,
            borderBottom: `1px solid ${tokens.hairline}`,
          }}
        >
          <MomentLabel>{t('teamOpt.timeline.team', 'Team')}</MomentLabel>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fill, minmax(min(100%, 240px), 1fr))',
              columnGap: 3,
              rowGap: 0.75,
              alignItems: 'start',
            }}
          >
            {teamSteps.map((track) => (
              <Meter
                key={track.key}
                track={track}
                frame={frame}
                teamData={teamData}
                effects={effects}
              />
            ))}
            <BuffList
              tracks={teamBuffs}
              frame={frame}
              teamData={teamData}
              effects={effects}
            />
          </Box>
        </Box>
      )}
      {/* a card a member: who they are, their stats then, their stacks, the buffs they give then */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
            lg: `repeat(${Math.min(4, members.length)}, minmax(0, 1fr))`,
          },
        }}
      >
        {members.map((characterKey, i) => {
          const own = tracks.filter((x) => x.owner === characterKey)
          const steps = own.filter((x) => x.kind === 'steps')
          const buffs = own.filter((x) => x.kind === 'ribbon')
          const up = buffs.filter((x) => trackValueAt(x, frame)).length
          const memberStats = stats?.[characterKey]
          return (
            <Box
              key={characterKey}
              sx={{
                p: pad,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: roomy ? 1.5 : 1.25,
                borderLeft: {
                  sm: i % 2 ? `1px solid ${tokens.hairline}` : 'none',
                  lg: i ? `1px solid ${tokens.hairline}` : 'none',
                },
                borderTop: {
                  xs: i ? `1px solid ${tokens.hairline}` : 'none',
                  sm: i > 1 ? `1px solid ${tokens.hairline}` : 'none',
                  lg: 'none',
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <MemberAvatar characterKey={characterKey} size={26} />
                <Typography noWrap sx={{ fontSize: 14, fontWeight: 650 }}>
                  <CharacterName characterKey={characterKey} gender={gender} />
                </Typography>
                {onField === characterKey && (
                  <Box
                    component="span"
                    sx={(theme) => ({
                      ml: 'auto',
                      flexShrink: 0,
                      px: 0.75,
                      borderRadius: 999,
                      fontSize: 10.5,
                      fontWeight: 650,
                      lineHeight: '18px',
                      color: colorOf(theme, characterKey),
                      bgcolor: alpha(colorOf(theme, characterKey), 0.14),
                    })}
                  >
                    {t('teamOpt.timeline.onField', 'On field')}
                  </Box>
                )}
              </Box>
              {memberStats && (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    columnGap: 1.5,
                    rowGap: 0.125,
                  }}
                >
                  {memberStats.map((stat) => (
                    <Box
                      key={stat.key}
                      sx={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        gap: 0.75,
                        fontSize: 12,
                        lineHeight: '20px',
                        minWidth: 0,
                      }}
                    >
                      <Box
                        component="span"
                        sx={{
                          color: 'text.secondary',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {stat.name}
                      </Box>
                      <Box component="span" sx={{ fontWeight: 650, ...numSx }}>
                        {stat.value}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
              {steps.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {steps.map((track) => (
                    <Meter
                      key={track.key}
                      track={track}
                      frame={frame}
                      teamData={teamData}
                      effects={effects}
                      characterKey={characterKey}
                    />
                  ))}
                </Box>
              )}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.75,
                  // (a hairline from the stats above: what the member has, then what it gives)
                  ...((memberStats || steps.length > 0) && {
                    pt: roomy ? 1.5 : 1.25,
                    borderTop: `1px solid ${tokens.hairline}`,
                  }),
                }}
              >
                <MomentLabel>
                  {t('teamOpt.timeline.buffsNow', 'Buffs')}
                </MomentLabel>
                {up ? (
                  <BuffList
                    tracks={buffs}
                    frame={frame}
                    teamData={teamData}
                    effects={effects}
                    characterKey={characterKey}
                  />
                ) : (
                  <Typography
                    sx={{ fontSize: 12, color: 'text.secondary', opacity: 0.7 }}
                  >
                    {t('teamOpt.timeline.noBuffsNow', 'None now')}
                  </Typography>
                )}
              </Box>
            </Box>
          )
        })}
      </Box>
      {children && (
        <Box sx={{ p: pad, borderTop: `1px solid ${tokens.hairline}` }}>
          {/* (a readable measure: its rows are a name and a number) */}
          <Box sx={{ maxWidth: 680 }}>{children}</Box>
        </Box>
      )}
    </Box>
  )
}

/**
 * A buff's short name (its talent: "Elemental Skill", "A1", "C2"; its weapon or set; the team
 * effect it is), and for its tooltip its condition and the talent's own name
 */
function useShortName() {
  const { t } = useTranslation('page_team')
  return (track: TimelineTrack, info: TrackInfo): ReactNode =>
    track.group === 'gear'
      ? info.label
      : (talentLabel(t, info.talent) ??
        (track.owner === 'team' ? info.source : undefined) ??
        info.label)
}
function ShortNameTip({ info }: { info: TrackInfo }) {
  return (
    <Suspense fallback="">
      {info.condition && <Box sx={{ fontWeight: 600 }}>{info.condition}</Box>}
      {info.source && <Box sx={{ opacity: 0.75 }}>{info.source}</Box>}
    </Suspense>
  )
}

/**
 * A stack count or resource at a moment: its short name, its value and a bar of how full it is,
 * then what it gives at that count
 */
function Meter({
  track,
  frame,
  teamData,
  effects,
  characterKey,
}: {
  track: TimelineTrack
  frame: number
  teamData: TeamData | undefined
  effects?: MomentEffects
  characterKey?: CharacterKey
}) {
  const colorOf = useLaneColor()
  const info = useTrackInfo(track, teamData)
  const shortName = useShortName()
  const now = trackValueAt(track, frame)
  const text = trackTextAt(track, frame)
  const value = +now || 0
  return (
    <Box
      sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.375 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          fontSize: 12.5,
          lineHeight: '18px',
        }}
      >
        <Tooltip
          arrow
          placement="top-start"
          enterDelay={300}
          title={<ShortNameTip info={info} />}
        >
          <Box
            component="span"
            sx={{
              fontWeight: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            <Suspense fallback="…">{shortName(track, info)}</Suspense>
          </Box>
        </Tooltip>
        <Box component="span" sx={{ fontWeight: 650, flexShrink: 0, ...numSx }}>
          {text && text !== now ? (
            text
          ) : (
            <>
              {value}
              <Box
                component="span"
                sx={{ color: 'text.disabled', fontWeight: 500 }}
              >
                /{track.max}
              </Box>
            </>
          )}
        </Box>
      </Box>
      <Box
        sx={(theme) => ({
          height: 4,
          borderRadius: 999,
          bgcolor: alpha(theme.palette.text.primary, 0.08),
          overflow: 'hidden',
        })}
      >
        <Box
          sx={(theme) => ({
            height: '100%',
            width: `${(value / track.max) * 100}%`,
            borderRadius: 999,
            bgcolor: characterKey ? colorOf(theme, characterKey) : tokens.gold,
            transition: `width .18s ${tokens.ease}`,
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          })}
        />
      </Box>
      {value > 0 && !track.resource && (
        <Box sx={effectsSx}>
          <EffectsOf parts={[{ track, value: now }]} effects={effects} />
        </Box>
      )}
    </Box>
  )
}

/**
 * The buffs up at a moment, a row each, by where they come from: a member's talent ("Elemental
 * Skill" with all it gives then), a weapon, an artifact set; then the ones on all rotation, folded
 */
function BuffList({
  tracks,
  frame,
  teamData,
  effects,
  characterKey,
}: {
  tracks: TimelineTrack[]
  frame: number
  teamData: TeamData | undefined
  effects?: MomentEffects
  /** Whose buffs (their colour) */
  characterKey?: CharacterKey
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  // (each track's talent: the buffs of one talent are one row)
  const talents = useMemo(
    () => new Map(tracks.map((x) => [x.key, trackInfo(x, teamData).talent])),
    [tracks, teamData]
  )
  const up = tracks.filter((x) => trackValueAt(x, frame))
  // (a weapon's or set's effect is listed like a timed one even when it is on all rotation)
  const named = (x: TimelineTrack) => !x.constant || x.group === 'gear'
  const group = (list: TimelineTrack[]) => {
    const rows: TimelineTrack[][] = []
    const bySource = new Map<string, TimelineTrack[]>()
    for (const track of list) {
      const talent = talents.get(track.key)
      const source =
        track.group === 'gear'
          ? `${track.owner}|${track.path[0]}`
          : talent
            ? `${track.owner}|${talent}`
            : ''
      const row = source && bySource.get(source)
      if (row) row.push(track)
      else {
        const next = [track]
        if (source) bySource.set(source, next)
        rows.push(next)
      }
    }
    return rows
  }
  const rows = group(up.filter(named))
  const always = group(up.filter((x) => !named(x)))
  const alwaysCount = always.length
  return (
    <>
      {rows.map((row) => (
        <BuffRow
          key={row[0].key}
          tracks={row}
          frame={frame}
          teamData={teamData}
          effects={effects}
          characterKey={characterKey}
        />
      ))}
      {!!alwaysCount && (
        <Box sx={{ minWidth: 0 }}>
          <ButtonBase
            onClick={() => setOpen((x) => !x)}
            aria-expanded={open}
            sx={{
              gap: 0.5,
              px: 0.5,
              ml: -0.5,
              py: 0.25,
              borderRadius: 1,
              fontSize: 12,
              fontWeight: 600,
              color: 'text.secondary',
              '&:hover': { color: 'text.primary' },
              ...quickSx,
              ...focusSx,
            }}
          >
            <ExpandMoreRoundedIcon
              sx={{
                fontSize: 16,
                transform: open ? 'rotate(180deg)' : 'none',
                transition: `transform .16s ${tokens.ease}`,
              }}
            />
            {t('teamOpt.timeline.alwaysOnCount', {
              defaultValue: 'Always on ({{count}})',
              count: alwaysCount,
            })}
          </ButtonBase>
          {open && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0.75,
                pt: 0.75,
              }}
            >
              {always.map((row) => (
                <BuffRow
                  key={row[0].key}
                  tracks={row}
                  frame={frame}
                  teamData={teamData}
                  effects={effects}
                  characterKey={characterKey}
                  quiet
                />
              ))}
            </Box>
          )}
        </Box>
      )}
    </>
  )
}

/**
 * One source's buffs up at a moment, on one line: a mark in its owner's colour (gold: a weapon's
 * or set's), its short name, what they give then ("+400 ATK  −30% Electro RES"), and the time
 * they have left. Their conditions are in the name's tooltip.
 */
function BuffRow({
  tracks,
  frame,
  teamData,
  effects,
  characterKey,
  quiet = false,
}: {
  tracks: TimelineTrack[]
  frame: number
  teamData: TeamData | undefined
  effects?: MomentEffects
  characterKey?: CharacterKey
  /** On all rotation (folded under its toggle): a fainter mark */
  quiet?: boolean
}) {
  const colorOf = useLaneColor()
  const { t } = useTranslation('page_team')
  const [track] = tracks
  const info = useTrackInfo(track, teamData)
  const shortName = useShortName()
  const parts = tracks.flatMap((x) => {
    const seg = x.segments.find((s) => s.start <= frame && frame < s.end)
    return seg ? [{ track: x, value: seg.value, end: seg.end }] : []
  })
  if (!parts.length) return null
  // (the time left: the soonest and the latest to end when they differ)
  const ends = parts.filter((p) => !p.track.constant).map((p) => p.end)
  const soonest = ends.length ? Math.min(...ends) : undefined
  const latest = ends.length ? Math.max(...ends) : undefined
  const state =
    parts.length === 1 && parts[0].value !== 'on' ? parts[0].value : undefined
  return (
    <Box sx={{ display: 'flex', gap: 1, minWidth: 0 }}>
      <Box
        aria-hidden
        sx={(theme) => ({
          width: 3,
          flexShrink: 0,
          alignSelf: 'stretch',
          borderRadius: 999,
          bgcolor:
            track.group === 'gear'
              ? alpha(tokens.gold, quiet ? 0.35 : 0.8)
              : characterKey
                ? alpha(colorOf(theme, characterKey), quiet ? 0.35 : 0.85)
                : alpha(theme.palette.text.primary, quiet ? 0.18 : 0.35),
        })}
      />
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'baseline',
          gap: 1,
        }}
      >
        <Box sx={[effectsSx, { flex: 1 }]}>
          <Tooltip
            arrow
            placement="top-start"
            enterDelay={300}
            title={
              parts.length === 1 ? (
                <ShortNameTip info={info} />
              ) : (
                <Box
                  sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
                >
                  {parts.map((p) => (
                    <PartTip
                      key={p.track.key}
                      track={p.track}
                      teamData={teamData}
                    />
                  ))}
                </Box>
              )
            }
          >
            <Box
              component="span"
              sx={{
                fontSize: 12.5,
                fontWeight: 600,
                color: 'text.primary',
                whiteSpace: 'nowrap',
              }}
            >
              <Suspense fallback="…">{shortName(track, info)}</Suspense>
            </Box>
          </Tooltip>
          {state && (
            <Box component="span" sx={stateSx}>
              <Suspense fallback={state}>{stateName(info, state)}</Suspense>
            </Box>
          )}
          {info.teamBuff && (
            <Tooltip
              arrow
              title={t('teamOpt.timeline.wholeTeam', 'Buffs the whole team')}
            >
              <GroupsRoundedIcon
                aria-label={t(
                  'teamOpt.timeline.wholeTeam',
                  'Buffs the whole team'
                )}
                sx={{
                  alignSelf: 'center',
                  fontSize: 15,
                  color: 'text.secondary',
                  flexShrink: 0,
                }}
              />
            </Tooltip>
          )}
          <EffectsOf parts={parts} effects={effects} />
        </Box>
        {soonest !== undefined && latest !== undefined && (
          <Box
            component="span"
            sx={{
              flexShrink: 0,
              fontSize: 11.5,
              whiteSpace: 'nowrap',
              color: 'text.secondary',
              ...numSx,
            }}
          >
            {soonest === latest
              ? `${seconds(soonest - frame)} s`
              : `${seconds(soonest - frame)}–${seconds(latest - frame)} s`}
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** One of a row's buffs in its tooltip: its condition, then its talent's name */
function PartTip({
  track,
  teamData,
}: {
  track: TimelineTrack
  teamData: TeamData | undefined
}) {
  const info = useTrackInfo(track, teamData)
  return (
    <Box>
      <ShortNameTip info={{ ...info, source: undefined }} />
    </Box>
  )
}

/** A row's name and what it gives, flowing onto more lines when narrow */
const effectsSx = {
  minWidth: 0,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  columnGap: 1.25,
  rowGap: 0.125,
  fontSize: 12,
  lineHeight: '18px',
} as const

/** A buff's state when it has several (an element, a mode) */
const stateSx = (theme: Theme) => ({
  flexShrink: 0,
  px: 0.625,
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 600,
  lineHeight: '16px',
  whiteSpace: 'nowrap' as const,
  color: 'text.secondary',
  border: `1px solid ${alpha(theme.palette.text.primary, 0.14)}`,
})

/**
 * What buffs give in their states now ("+400 ATK", "−30% Electro RES"; else a line of what they
 * do), the same effect once; a placeholder while the moment is worked out, nothing without figures
 */
function EffectsOf({
  parts,
  effects,
}: {
  parts: { track: TimelineTrack; value: string }[]
  effects?: MomentEffects
}) {
  if (!effects) return null
  const lists = parts.map((p) =>
    effects.get(
      momentBuffKey({
        owner: p.track.owner,
        path: p.track.path,
        value: p.value,
      })
    )
  )
  if (lists.some((x) => !x))
    return <Skeleton variant="text" width={110} sx={{ fontSize: 12, my: 0 }} />
  const seen = new Set<string>()
  const all = lists.flatMap((list) =>
    (list ?? []).filter((effect) => {
      const key = `${effect.stat ?? effect.key}|${effect.value}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  )
  // (without values, what it does in words: one line is enough)
  const valued = all.filter((effect) => effect.value !== undefined)
  const shown = valued.length ? valued : all.slice(0, 1)
  return (
    <>
      {shown.map((effect) => (
        <EffectText key={`${effect.stat ?? ''}${effect.key}`} effect={effect} />
      ))}
    </>
  )
}

/** A small label over a part of the moment's panel (Team, Buffs) */
function MomentLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      component="span"
      sx={{
        fontSize: 11.5,
        fontWeight: 600,
        letterSpacing: '0.01em',
        color: 'text.secondary',
        lineHeight: 1.2,
      }}
    >
      {children}
    </Typography>
  )
}

/** A playhead's head: a small triangle on top of its line */
const playheadHead = (color: string) => ({
  content: '""',
  position: 'absolute',
  top: -4,
  left: -3.5,
  width: 8,
  height: 5,
  bgcolor: color,
  clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
})

/** A group's toggle: past the names column where that is narrow (a phone's, avatars only) */
const groupLabelSx = {
  width: 'auto',
  minWidth: 'var(--timeline-names)',
  zIndex: 4,
}

const laneLabelSx = (theme: Theme) => ({
  position: 'sticky' as const,
  left: 0,
  zIndex: 3,
  width: 'var(--timeline-names)',
  flexShrink: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 0.75,
  pl: 1.25,
  pr: 1,
  bgcolor: theme.palette.contentDark.main,
})

/** What gave Energy, by name: a weapon, an artifact set, Electro Resonance */
function energyItemName(
  t: (key: string, fallback: string) => string,
  item: EnergyItem
) {
  if (item.kind === 'weapon') return t(`weaponNames_gen:${item.key}`, item.key)
  if (item.kind === 'set') return t(`artifactNames_gen:${item.key}`, item.key)
  return t('teamOpt.timeline.electroResonance', 'Electro Resonance')
}
