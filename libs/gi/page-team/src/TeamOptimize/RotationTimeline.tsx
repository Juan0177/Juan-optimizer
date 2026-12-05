import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { EnergyGauge } from '@genshin-optimizer/engine/energy'
import type {
  ParsedRotation,
  SimBuffOwner,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { momentSnapshots } from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  ArtifactSetName,
  CharacterName,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import BoltIcon from '@mui/icons-material/Bolt'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import {
  alpha,
  Box,
  ButtonBase,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material'
import type { Theme } from '@mui/material/styles'
import type { ReactNode } from 'react'
import {
  createContext,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { HitLabel } from './AttackName'
import { AURA_NAME, AuraChips, auraColor } from './auras'
import type { TeamBuff } from './buffs'
import { describeTimed } from './buffs'
import { EffectText, talentLabel } from './buffText'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import {
  reactionColor,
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
import { stepText } from './simText'
import type { MomentEffects, TimelineTrack } from './timelineModel'
import {
  auraLanes,
  aurasAt,
  damagingHits,
  momentBuffKey,
  onFieldAt,
  timelineTracks,
  trackTextAt,
  trackValueAt,
} from './timelineModel'
import { focusSx, numSx, quickSx, tokens } from './ui'
import type { TimelineEnergy } from './useEnergyTimeline'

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
  lane: 36,
  track: 20,
  names: 156,
  name: 13,
  label: 11.5,
}
/** The compact chart on a phone: avatars only, so the chart has the width */
const PHONE: Sizes = { ...COMPACT, names: 46 }
const ROOMY: Sizes = {
  lane: 46,
  track: 26,
  names: 300,
  name: 14.5,
  label: 12.5,
}
/** The detailed window on a short screen (a phone in landscape): the chart over the room it has */
const SHORT: Sizes = {
  lane: 34,
  track: 18,
  names: 150,
  name: 12.5,
  label: 11,
}
/** A screen too short for the roomy measures (a phone in landscape) */
export const SHORT_SCREEN = '(max-height: 520px)'
const SizeContext = createContext<Sizes>(COMPACT)

type SimAction = SimulationResult['actions'][number]

/** A member's lane colour: its element's, from the theme */
export const laneColor = (theme: Theme, characterKey: CharacterKey) => {
  const ele = getCharEle(characterKey)
  const palette = (
    theme.palette as unknown as Record<string, { main: string }>
  )[ele]
  return palette?.main ?? theme.palette.primary.main
}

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
  renderHit,
  stats,
  onMoment,
  effects,
  detail = false,
  onOpenDetail,
  pinned,
  onPin,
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
  energyToggle?: { on: boolean; onChange: (on: boolean) => void }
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
  /**
   * The pinned moment, kept by the page (with `onPin`): the writer's timeline and its detailed
   * window share it, so a moment pinned in one is pinned in the other
   */
  pinned?: TimelinePin
  onPin?: (pin: TimelinePin | undefined) => void
  /** A bar pressed: its member and its frames (the attack window for it, under KQM's results) */
  onAction?: (action: {
    characterKey: CharacterKey
    start: number
    frames: number
    /** The action as written (E, tE, N4, CA, Q…) */
    text: string
  }) => void
  /**
   * A hit clicked (its mark under the lane: an off-field member's too, which has no bar to press),
   * after it is pinned
   */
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
  /** More about a pinned hit (its stats, its attack), under what is up at that moment */
  renderHit?: (hit: SimHit) => ReactNode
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
  const size = detail ? (short ? SHORT : ROOMY) : phone ? PHONE : COMPACT
  const nameColumn = size.names
  const start = sim.start
  const length = Math.max(1, sim.frames)
  const flat = useMemo(() => flatActions(rotation), [rotation])
  const opener = useMemo(() => openerActions(rotation), [rotation])
  const totalSeconds = length / FPS
  const step =
    RULER_STEPS.find((s) => totalSeconds / s <= 10) ??
    RULER_STEPS[RULER_STEPS.length - 1]
  const marks = Array.from(
    { length: Math.floor(totalSeconds / step) + 1 },
    (_, i) => i * step
  )
  // with several rotations shown: where each starts (the opener played before them, its own)
  const rotationMarks = useMemo(() => {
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
  // the hits, with their damage: per member one mark a frame (its hits there added up)
  const hits = useMemo(() => damagingHits(sim), [sim])
  // juanlab: the reactions the on-field member triggers (a row of their own)
  const fieldReactions = useMemo(
    () => reactionEvents(sim, { onFieldOnly: true }),
    [sim]
  )
  const reactionName = useReactionName()
  const reactionSeconds = useReactionSeconds(sim.start)
  const { byMember, top, total, cumulative } = useMemo(() => {
    const byMember = new Map<CharacterKey, Map<number, number>>()
    let top = 0
    let total = 0
    const cumulative: { t: number; total: number }[] = []
    for (const h of hits) {
      const d = damage?.(h) ?? 0
      const frames = byMember.get(h.characterKey) ?? new Map<number, number>()
      const sum = (frames.get(h.t) ?? 0) + d
      frames.set(h.t, sum)
      byMember.set(h.characterKey, frames)
      top = Math.max(top, sum)
      total += d
      cumulative.push({ t: h.t, total })
    }
    return { byMember, top, total, cumulative }
  }, [hits, damage])
  const figures = !!damage && total > 0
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
  const plotRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  // whether the strip goes on past either side of its box (it scrolls sideways)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const measureEdges = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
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
  const [ownPin, setOwnPin] = useState<TimelinePin>()
  const pin = onPin ? pinned : ownPin
  const setPin = useCallback(
    (next: TimelinePin | undefined) => (onPin ? onPin(next) : setOwnPin(next)),
    [onPin]
  )
  // (another rotation: its moments are others; not when first shown, so that a pin handed over
  // from the writer's timeline to the detailed window stays)
  const shownSim = useRef(sim)
  useEffect(() => {
    if (shownSim.current === sim) return
    shownSim.current = sim
    setPin(undefined)
    store.set(undefined)
  }, [sim, store, setPin])
  /** The hit at a moment: the nearest within a few pixels, on the pointed member's lane first */
  const hitAt = useCallback(
    (moment: Moment) => {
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
    [hits, length, damage]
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
      frame: Math.round(start + x * length),
      lane: (lane?.dataset['lane'] as CharacterKey | undefined) || undefined,
    }
  }
  const raf = useRef(0)
  const onPointerMove = (e: React.PointerEvent) => {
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
  const pinAt = (moment: Moment | undefined) => {
    if (!moment) return undefined
    const hit = hitAt(moment)
    setPin({ frame: hit?.t ?? moment.frame, hit })
    return hit
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    // (Escape unpins first; the detailed window closes on the next one)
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

  return (
    <SizeContext.Provider value={size}>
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
            alignItems: 'center',
            gap: 1,
            gridColumn: '1 / -1',
          }}
        >
          {onOpenDetail && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.timeline.detailedTip',
                'The enemy’s auras, every stack, resource and buff over time, each member’s stats at any moment, and the damage as it adds up.'
              )}
            >
              <ButtonBase
                onClick={onOpenDetail}
                sx={{
                  gap: 0.625,
                  px: 1.25,
                  minHeight: 30,
                  flexShrink: 0,
                  borderRadius: tokens.radius.control,
                  fontSize: 12.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  border: `1px solid ${tokens.hairlineStrong}`,
                  ...quickSx,
                  ...focusSx,
                  '&:hover': { bgcolor: tokens.hover },
                }}
              >
                <OpenInFullIcon sx={{ fontSize: 14 }} />
                {t('teamOpt.timeline.openDetail', 'Detailed timeline')}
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
            />
          )}
          <Readout
            store={store}
            pin={pin}
            sim={sim}
            tracks={teamTracks}
            teamData={teamData}
            hitAt={hitAt}
            damage={figures ? damage : undefined}
            cumulative={cumulative}
            total={total}
            brief={detail}
            panel={!detail && !!pin}
            energy={energy}
            onUnpin={() => setPin(undefined)}
          />
        </Box>
        <Box
          sx={(theme) => ({
            position: 'relative',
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
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
              onClick={(e) => {
                // (a block opens its step: not a pin)
                if ((e.target as HTMLElement).closest('button')) return
                const hit = pinAt(momentOf(e))
                if (hit) onHit?.(hit)
              }}
              onKeyDown={onKeyDown}
              sx={{
                '--timeline-names': `${nameColumn}px`,
                minWidth: nameColumn + totalSeconds * MIN_PX_PER_SECOND,
                position: 'relative',
                pb: 0.75,
                cursor: 'crosshair',
                outline: 'none',
                '&:focus-visible': {
                  boxShadow: `inset 0 0 0 2px ${alpha(tokens.gold, 0.6)}`,
                },
              }}
            >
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
                  {rotationMarks.map((m) => (
                    <Typography
                      key={`r${m.t}`}
                      component="span"
                      sx={(theme) => ({
                        position: 'absolute',
                        left: pct(m.t),
                        top: 2,
                        pl: 0.625,
                        fontSize: 11,
                        fontWeight: 650,
                        lineHeight: '15px',
                        whiteSpace: 'nowrap',
                        color: m.counted ? tokens.gold : 'text.secondary',
                        borderLeft: `2px solid ${m.counted ? alpha(tokens.gold, 0.7) : alpha(theme.palette.text.primary, 0.3)}`,
                      })}
                    >
                      {m.label === 'opener'
                        ? t('teamOpt.timeline.opener', 'Opener')
                        : t('teamOpt.timeline.rotationN', {
                            defaultValue: 'Rotation {{n}}',
                            n: m.label,
                          })}
                      {m.counted &&
                        size !== PHONE &&
                        ` · ${t('teamOpt.timeline.countedTag', 'counted')}`}
                    </Typography>
                  ))}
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
              {detail && !!auras.length && (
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
              )}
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
              {members.map((characterKey) => (
                <Box key={characterKey} data-lane={characterKey}>
                  <Box
                    sx={(theme) => ({
                      display: 'flex',
                      alignItems: 'stretch',
                      height: size.lane,
                      borderTop: `1px solid ${alpha(theme.palette.text.primary, 0.06)}`,
                    })}
                  >
                    <Box sx={laneLabelSx}>
                      <MemberAvatar
                        characterKey={characterKey}
                        size={detail ? 28 : 22}
                      />
                      {size !== PHONE && (
                        <Typography
                          noWrap
                          sx={{
                            fontSize: size.name,
                            fontWeight: 600,
                            minWidth: 0,
                          }}
                        >
                          <CharacterName
                            characterKey={characterKey}
                            gender={gender}
                          />
                        </Typography>
                      )}
                    </Box>
                    <Box sx={{ position: 'relative', flex: 1, mr: 1.5 }}>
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
                      {rotationMarks.map(
                        (m) =>
                          m.t > start && (
                            <Box
                              key={`r${m.t}`}
                              sx={(theme) => ({
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: pct(m.t),
                                borderLeft: `1px dashed ${alpha(theme.palette.text.primary, 0.3)}`,
                              })}
                            />
                          )
                      )}
                      {(stalls.get(characterKey) ?? []).map((w) => (
                        <Tooltip
                          key={`stall-${w.t}`}
                          arrow
                          disableInteractive
                          title={
                            w.energy ? (
                              <TipCard
                                title={t('teamOpt.timeline.energyWait', {
                                  defaultValue:
                                    'Waits {{seconds}} s for Energy',
                                  seconds: seconds(w.frames),
                                })}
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
                                        defaultValue:
                                          'Waits {{seconds}} s for {{action}}',
                                        seconds: seconds(w.frames),
                                        action: w.action,
                                      })
                                    : t('teamOpt.timeline.waitsSwap', {
                                        defaultValue:
                                          'Waits {{seconds}} s to swap in',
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
                          }
                        >
                          <Box
                            aria-label={`${t('teamOpt.timing.kind.wait', 'Wait')} ${seconds(w.frames)} s`}
                            sx={(theme) => ({
                              position: 'absolute',
                              top: 6,
                              height: size.lane - 16,
                              left: pct(w.t),
                              width: span(w.t, w.t + w.frames),
                              display: 'flex',
                              alignItems: 'center',
                              px: 0.5,
                              overflow: 'hidden',
                              whiteSpace: 'nowrap',
                              borderRadius: 1,
                              fontSize: 10.5,
                              fontWeight: 700,
                              ...numSx,
                              // (an energy wait in its member's colour, a cooldown's in warning)
                              color: w.energy
                                ? laneColor(theme, characterKey)
                                : 'warning.main',
                              backgroundImage: `repeating-linear-gradient(135deg, ${alpha(w.energy ? laneColor(theme, characterKey) : theme.palette.warning.main, 0.22)} 0 4px, transparent 4px 8px)`,
                              boxShadow: `inset 0 0 0 1px ${alpha(w.energy ? laneColor(theme, characterKey) : theme.palette.warning.main, 0.45)}`,
                            })}
                          >
                            {w.energy && <BoltIcon />}
                            {seconds(w.frames)} s
                          </Box>
                        </Tooltip>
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
                            role="img"
                            aria-label={`${t('teamOpt.timing.swap', 'Swap')} ${seconds(w.start - start)} s`}
                            sx={(theme) => ({
                              position: 'absolute',
                              top: 6,
                              height: size.lane - 16,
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
                        const rangeLabel = a.outOfRange
                          ? t('teamOpt.timing.kind.outOfRange', 'Out of range')
                          : undefined
                        const own = a.wait
                          ? (rangeLabel ??
                            a.during ??
                            t('teamOpt.timing.kind.wait', 'Wait'))
                          : action
                            ? (a.variant?.label ?? actionName(t, action))
                            : t('teamOpt.timing.entry', 'Entry (automatic)')
                        // (an action with the state it leaves its member in: named for both)
                        const state = a.parts?.find((p) => p.during)?.during
                        const name = state ? `${own} · ${state}` : own
                        const headShare = a.parts
                          ? (a.parts[0]!.frames / Math.max(1, a.frames)) * 100
                          : 0
                        return (
                          <Tooltip
                            key={`${a.start}-${a.index ?? (a.wait ? 'wait' : 'entry')}`}
                            arrow
                            disableInteractive
                            title={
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
                                {seconds(a.start - start + a.frames)} s ·{' '}
                                {a.frames}{' '}
                                {t('teamOpt.timing.framesShort', 'f')}
                                {a.parts?.map((p) => (
                                  <Box
                                    key={p.start}
                                    sx={{
                                      display: 'flex',
                                      gap: 1,
                                      opacity: 0.85,
                                    }}
                                  >
                                    <Box
                                      component="span"
                                      sx={{
                                        fontFamily: 'ui-monospace, monospace',
                                      }}
                                    >
                                      {p.outOfRange
                                        ? 'OUT'
                                        : p.during
                                          ? `${p.during} ${p.text}`
                                          : p.text}
                                    </Box>
                                    <span>
                                      {seconds(p.start - start)}–
                                      {seconds(p.start - start + p.frames)} s
                                    </span>
                                  </Box>
                                ))}
                                {isEdited && (
                                  <Box sx={{ color: 'primary.main' }}>
                                    {t('teamOpt.timing.edited', 'Edited')}
                                  </Box>
                                )}
                              </Box>
                            }
                          >
                            <ButtonBase
                              // (an automatic entry has no step to open: shown, not pressed)
                              aria-disabled={index === undefined}
                              tabIndex={index === undefined ? -1 : 0}
                              disableRipple={index === undefined}
                              onClick={() => {
                                // (in the detailed view: the moment it starts, pinned, so the panel
                                // shows it; the view stays open)
                                if (detail)
                                  setPin({
                                    frame: a.start,
                                    hit: hits.find((h) => h.t === a.start),
                                  })
                                onAction?.({
                                  characterKey,
                                  start: a.start,
                                  frames: a.frames,
                                  text: a.text,
                                })
                                if (index !== undefined) onSelect(index)
                              }}
                              aria-label={`${name} ${seconds(a.start - start)} s`}
                              aria-pressed={isSelected}
                              sx={(theme) => {
                                const color = laneColor(theme, characterKey)
                                return {
                                  position: 'absolute',
                                  top: 6,
                                  height: size.lane - 16,
                                  left: pct(a.start),
                                  width: `max(4px, calc(${pct(start + a.frames)} - 1px))`,
                                  px: 0.5,
                                  justifyContent: 'flex-start',
                                  overflow: 'hidden',
                                  // (a block too short for its label: none, else its end fades
                                  // out rather than cutting a letter; the tooltip names it)
                                  containerType: 'inline-size',
                                  '& .tl-label': {
                                    maskImage:
                                      'linear-gradient(90deg, #000 calc(100% - 6px), transparent)',
                                  },
                                  '@container (max-width: 18px)': {
                                    '& .tl-label': { visibility: 'hidden' },
                                  },
                                  borderRadius: 1,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  fontFamily: 'ui-monospace, monospace',
                                  whiteSpace: 'nowrap',
                                  color: a.during
                                    ? 'text.primary'
                                    : a.wait
                                      ? 'text.secondary'
                                      : theme.palette.getContrastText(color),
                                  bgcolor: a.during
                                    ? alpha(color, 0.28)
                                    : a.wait
                                      ? 'transparent'
                                      : alpha(
                                          color,
                                          index !== undefined || action
                                            ? 0.82
                                            : 0.35
                                        ),
                                  // (the action solid, the state it leaves after it tinted)
                                  ...(a.parts && {
                                    color: 'text.primary',
                                    bgcolor: alpha(color, 0.28),
                                  }),
                                  backgroundImage: a.parts
                                    ? `linear-gradient(90deg, ${alpha(color, 0.82)} 0 ${headShare}%, transparent ${headShare}%)`
                                    : a.wait && !a.during
                                      ? `repeating-linear-gradient(135deg, ${alpha(theme.palette.text.primary, 0.12)} 0 4px, transparent 4px 8px)`
                                      : 'none',
                                  boxShadow: isSelected
                                    ? `0 0 0 2px ${theme.palette.background.default}, 0 0 0 4px ${theme.palette.primary.main}`
                                    : isEdited
                                      ? `inset 0 0 0 2px ${theme.palette.primary.main}`
                                      : `inset 0 0 0 1px ${alpha(theme.palette.common.black, 0.25)}`,
                                  zIndex: isSelected ? 2 : 1,
                                  transition: 'filter .12s, box-shadow .12s',
                                  cursor:
                                    index === undefined ? 'default' : 'pointer',
                                  '&:hover': {
                                    filter:
                                      index === undefined
                                        ? 'none'
                                        : 'brightness(1.15)',
                                  },
                                }
                              }}
                            >
                              <Box
                                component="span"
                                className="tl-label"
                                sx={{ display: 'block', minWidth: 0, flex: 1 }}
                              >
                                {a.parts
                                  ? `${stepText(t, a.text)}${state ? ` · ${state}` : ''}`
                                  : rangeLabel
                                    ? 'OUT'
                                    : a.during
                                      ? `${a.during} ${stepText(t, a.text)}`
                                      : stepText(t, a.text)}
                              </Box>
                            </ButtonBase>
                          </Tooltip>
                        )
                      })}
                      {/* each hit, a mark under the lane: as tall as its damage */}
                      {[...(byMember.get(characterKey) ?? [])].map(
                        ([frame, d]) => (
                          <Box
                            key={frame}
                            sx={(theme) => ({
                              position: 'absolute',
                              bottom: 2,
                              left: pct(frame),
                              width: '2px',
                              height: figures ? 3 + 9 * Math.sqrt(d / top) : 5,
                              borderRadius: 1,
                              bgcolor: alpha(
                                laneColor(theme, characterKey),
                                pin?.hit?.t === frame &&
                                  pin.hit.characterKey === characterKey
                                  ? 1
                                  : 0.9
                              ),
                              boxShadow:
                                pin?.hit?.t === frame &&
                                pin.hit.characterKey === characterKey
                                  ? `0 0 0 2px ${tokens.gold}`
                                  : 'none',
                            })}
                          />
                        )
                      )}
                    </Box>
                  </Box>
                  {energy?.gauges[characterKey] && (
                    <EnergyRow
                      characterKey={characterKey}
                      gauge={energy.gauges[characterKey]!}
                      er={energy.er[characterKey]}
                      value={detail}
                      store={store}
                      pin={pin}
                      start={start}
                      length={length}
                      pct={pct}
                    />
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
              {/* juanlab: the on-field member's reactions, a mark each where it lands */}
              {!!fieldReactions.length && (
                <Row
                  top
                  label={t('teamOpt.timeline.reactions.label', 'Reactions')}
                  height={size.track}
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
                          {reactionName(e)}
                        </>
                      }
                    >
                      <Box
                        aria-label={reactionName(e)}
                        sx={(theme) => ({
                          position: 'absolute',
                          top: '50%',
                          left: pct(e.t),
                          width: 7,
                          height: 7,
                          transform: 'translate(-50%, -50%) rotate(45deg)',
                          borderRadius: '1px',
                          bgcolor: reactionColor(theme, e.reaction),
                          // (reverse Melt and Vaporize: hollow, the weaker ×1.5)
                          ...(e.direction === 'reverse'
                            ? {
                                bgcolor: 'transparent',
                                boxShadow: `inset 0 0 0 1.5px ${reactionColor(theme, e.reaction)}`,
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
                            bgcolor: alpha(
                              laneColor(theme, characterKey),
                              0.85
                            ),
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
                {pin && (
                  <Box
                    sx={{
                      position: 'absolute',
                      top: 20,
                      bottom: 4,
                      left: pct(pin.frame),
                      width: '2px',
                      ml: '-1px',
                      borderRadius: 1,
                      bgcolor: tokens.gold,
                      boxShadow: `0 0 8px ${alpha(tokens.gold, 0.6)}`,
                      transition: `left .16s ${tokens.ease}`,
                      '@media (prefers-reduced-motion: reduce)': {
                        transition: 'none',
                      },
                    }}
                  />
                )}
                {/* a ring where a moment was just pinned */}
                {pin && (
                  <Box
                    key={pin.frame}
                    aria-hidden
                    sx={{
                      position: 'absolute',
                      top: 14,
                      left: pct(pin.frame),
                      width: 12,
                      height: 12,
                      ml: '-6px',
                      borderRadius: '50%',
                      border: `1.5px solid ${tokens.gold}`,
                      '@keyframes timelinePinRipple': {
                        from: { opacity: 0.9, transform: 'scale(.4)' },
                        to: { opacity: 0, transform: 'scale(2.2)' },
                      },
                      animation:
                        'timelinePinRipple .42s cubic-bezier(.2,.8,.2,1) both',
                      '@media (prefers-reduced-motion: reduce)': {
                        display: 'none',
                      },
                    }}
                  />
                )}
                <Box
                  ref={lineRef}
                  sx={(theme) => ({
                    position: 'absolute',
                    top: 20,
                    bottom: 4,
                    width: '1px',
                    opacity: 0,
                    bgcolor: alpha(theme.palette.text.primary, 0.6),
                    boxShadow: `0 0 6px ${alpha(theme.palette.text.primary, 0.35)}`,
                    transition: 'opacity .12s',
                    // the playhead's head
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      top: -3,
                      left: -2.5,
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      bgcolor: theme.palette.text.primary,
                      boxShadow: `0 0 8px ${alpha(theme.palette.text.primary, 0.6)}`,
                    },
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
        {shown && (
          <MomentPanel
            frame={shown.frame}
            hit={shown.hit}
            pinned={!!pin}
            roomy={detail}
            members={members}
            sim={sim}
            tracks={tracks}
            teamData={teamData}
            stats={stats}
            effects={effects}
            damage={figures ? damage : undefined}
            onUnpin={() => setPin(undefined)}
          >
            {pin?.hit && renderHit?.(pin.hit)}
          </MomentPanel>
        )}
      </Box>
    </SizeContext.Provider>
  )
})

/* ---------- each member's Energy ---------- */

/** A short tooltip: its title (a time or state beside it), label and value rows, a short note */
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

/**
 * A member's Energy under its lane (the timed ER calculator's): its gauge as the rotation fills
 * and spends it at the member's ER, a dot where particles reach it (filled: caught on the field)
 * on the gauge, and at each Burst the Energy it had then (short of what it needs: marked)
 */
function EnergyRow({
  characterKey,
  gauge,
  er,
  value,
  store,
  pin,
  start,
  length,
  pct,
}: {
  characterKey: CharacterKey
  gauge: EnergyGauge
  er: number | undefined
  /** Its Energy at the moment beside its name (the detailed view; else the readout shows it) */
  value: boolean
  store: MomentStore
  pin: TimelinePin | undefined
  start: number
  length: number
  pct: (frame: number) => string
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const size = useContext(SizeContext)
  const height = size.track + 10
  const end = start + length
  // (a step line: the Energy at the view's start, then each change in it)
  const line = useMemo(() => {
    const x = (frame: number) => ((frame - start) / length) * 1000
    const y = (energy: number) => 100 - (energy / gauge.capacity) * 100
    let last =
      gauge.points.filter((p) => p.frame <= start).at(-1)?.energy ??
      gauge.points[0]?.energy ??
      0
    const points = [`0,${y(last)}`]
    for (const p of gauge.points) {
      if (p.frame <= start || p.frame >= end) continue
      points.push(`${x(p.frame)},${y(last)}`, `${x(p.frame)},${y(p.energy)}`)
      last = p.energy
    }
    points.push(`1000,${y(last)}`)
    return points.join(' ')
  }, [gauge, start, end, length])
  const inView = (frame: number) => frame >= start && frame < end
  const top = (energy: number) =>
    `calc(3px + ${(1 - energy / gauge.capacity) * (height - 6)}px)`
  return (
    <Row
      indent
      height={height}
      label={
        <Tooltip
          arrow
          placement="top-start"
          title={
            <TipCard
              title={t('teamOpt.timeline.energyAt', {
                defaultValue: 'Energy at {{er}}% ER',
                er: Math.round((er ?? 1) * 1000) / 10,
              })}
              note={t(
                'teamOpt.timeline.energyLegend',
                '● caught  ○ off-field particles'
              )}
            />
          }
        >
          <span>
            {t('teamOpt.timeline.energy', 'Energy')}
            <Box component="span" sx={{ ml: 0.5, opacity: 0.7, ...numSx }}>
              {Math.round((er ?? 1) * 1000) / 10}%
            </Box>
          </span>
        </Tooltip>
      }
      value={value && <EnergyValue gauge={gauge} store={store} pin={pin} />}
    >
      <Box
        component="svg"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        sx={(theme) => ({
          position: 'absolute',
          inset: '3px 0 3px 0',
          width: '100%',
          height: 'calc(100% - 6px)',
          overflow: 'visible',
          color: laneColor(theme, characterKey),
        })}
      >
        <line
          x1="0"
          y1="0"
          x2="1000"
          y2="0"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        <polygon
          points={`${line} 1000,100 0,100`}
          fill="currentColor"
          fillOpacity="0.14"
        />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.9"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
      </Box>
      {gauge.arrivals
        .filter((a) => inView(a.frame))
        .map((a) => (
          <SuspenseTooltip
            key={`${a.frame}-${a.source}-${a.energy}`}
            arrow
            disableInteractive
            title={
              <TipCard
                title={
                  <>
                    <CharacterName characterKey={a.source} gender={gender} />{' '}
                    {t('teamOpt.timeline.particles', 'particles')}
                  </>
                }
                aside={`${seconds(a.frame - start)} s`}
                rows={[
                  {
                    key: 'gain',
                    label: a.caught
                      ? t('teamOpt.timeline.caught', 'Caught')
                      : t('teamOpt.timeline.offField', 'Off-field'),
                    value:
                      a.after - a.before < 0.05
                        ? t('teamOpt.timeline.gaugeFull', 'Full')
                        : `+${Math.round((a.after - a.before) * 10) / 10}`,
                  },
                  {
                    key: 'gauge',
                    label: t('teamOpt.timeline.gauge', 'Gauge'),
                    value: `${energyFigure(a.after)}/${gauge.capacity}`,
                  },
                ]}
              />
            }
          >
            <Box
              sx={(theme) => {
                const color = laneColor(theme, a.source)
                // (on a full gauge they give nothing: faint and small)
                const wasted = a.after - a.before < 0.05
                const dot = wasted ? 5 : 7
                return {
                  position: 'absolute',
                  left: pct(a.frame),
                  top: top(a.after),
                  width: dot,
                  height: dot,
                  ml: `${-dot / 2}px`,
                  mt: `${-dot / 2}px`,
                  borderRadius: '50%',
                  bgcolor: a.caught ? color : theme.palette.contentDark.main,
                  border: `1.5px solid ${color}`,
                  opacity: wasted ? 0.35 : 1,
                  zIndex: 1,
                }
              }}
            />
          </SuspenseTooltip>
        ))}
      {gauge.casts
        .filter((c) => inView(c.frame))
        .map((c) => {
          const short = c.short > 0.05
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
                      color: short ? 'error.main' : undefined,
                    },
                  ]}
                  note={
                    short
                      ? t(
                          'teamOpt.timeline.burstNever',
                          'Never enough within 30 s'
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
                  top: 0,
                  transform: 'translateX(calc(-100% - 2px))',
                  px: 0.375,
                  borderRadius: 0.75,
                  fontSize: 9.5,
                  fontWeight: 700,
                  lineHeight: '13px',
                  whiteSpace: 'nowrap',
                  ...numSx,
                  color: short ? 'error.main' : 'text.secondary',
                  bgcolor: (theme) =>
                    alpha(theme.palette.contentDark.main, 0.85),
                  zIndex: 1,
                }}
              >
                {energyFigure(c.energy)}/{c.cost}
              </Box>
            </Tooltip>
          )
        })}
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
 * Beside the timeline's controls: Energy shown or not (`energyToggle`), and while shown how long
 * the Bursts in view waited for it at the members' ER (each member's ER in its tooltip), that none
 * did, or that it is still being worked out
 */
function EnergyToggle({
  sim,
  energy,
  members,
  on,
  onChange,
}: {
  sim: SimulationResult
  energy: TimelineEnergy | undefined
  members: CharacterKey[]
  on: boolean
  onChange: (on: boolean) => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const ready = on && !!energy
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
  return (
    <SuspenseTooltip
      arrow
      title={
        !on ? (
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
            rows={members.map((k) => ({
              key: k,
              label: <CharacterName characterKey={k} gender={gender} />,
              value: `${Math.round((energy.er[k] ?? 1) * 1000) / 10}%`,
            }))}
            note={t('teamOpt.timeline.energyHide', 'Click to hide')}
          />
        )
      }
    >
      <ButtonBase
        aria-pressed={on}
        onClick={() => onChange(!on)}
        sx={(theme) => ({
          gap: 0.375,
          px: 1,
          minHeight: 26,
          flexShrink: 0,
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 650,
          whiteSpace: 'nowrap',
          ...numSx,
          color: !on
            ? 'text.secondary'
            : never
              ? 'error.main'
              : waited
                ? 'warning.main'
                : 'text.primary',
          border: `1px solid ${on ? alpha(theme.palette.text.primary, 0.28) : tokens.hairlineStrong}`,
          bgcolor: on ? tokens.raised : 'transparent',
          ...quickSx,
          ...focusSx,
          '&:hover': { bgcolor: tokens.hover },
          '& svg': { fontSize: 14 },
        })}
      >
        <BoltIcon />
        {!on
          ? t('teamOpt.timeline.energy', 'Energy')
          : !energy
            ? t('teamOpt.timeline.energyWorking', 'Energy…')
            : never
              ? t(
                  'teamOpt.timeline.energyNever',
                  'A Burst never has the Energy'
                )
              : waited
                ? t('teamOpt.timeline.energyWaited', {
                    defaultValue: 'Waits {{seconds}} s for Energy',
                    seconds: seconds(waited),
                  })
                : t('teamOpt.timeline.energyEnough', 'Energy enough')}
      </ButtonBase>
    </SuspenseTooltip>
  )
}

/* ---------- rows of the detailed view ---------- */

/** A row under the lanes: its label (and its value at the pointed moment), then its plot */
function Row({
  label,
  value,
  height: given,
  indent,
  top,
  children,
}: {
  label: ReactNode
  value?: ReactNode
  height?: number
  /** Under a member's lane: in line with its name */
  indent?: boolean
  /** A section of its own: a hairline above it */
  top?: boolean
  children: ReactNode
}) {
  const size = useContext(SizeContext)
  const height = given ?? size.track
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
  // own name ("After hitting an opponent with a Skill") does not say whose it is
  const [sheetKey] = track.path
  const item =
    track.group !== 'gear' ? undefined : allArtifactSetKeys.includes(
        sheetKey as ArtifactSetKey
      ) ? (
      <ArtifactSetName setKey={sheetKey as ArtifactSetKey} />
    ) : allWeaponKeys.includes(sheetKey as WeaponKey) ? (
      <WeaponName weaponKey={sheetKey as WeaponKey} />
    ) : undefined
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
    /** The talent or team effect it is in, by its name ("Scouring Anchor") */
    source: item ? undefined : info.title,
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
      : (color ?? (characterKey ? laneColor(theme, characterKey) : tokens.gold))
  return (
    <Box sx={{ pb: 0.5 }}>
      {steps.map((track) => (
        <TrackRow key={track.key} track={track} {...props} />
      ))}
      {!!buffs.length && (
        <Row
          indent={!!characterKey}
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
  const info = useTrackInfo(track, teamData)
  const TRACK = useContext(SizeContext).track
  const tint = (theme: Theme) =>
    track.group === 'gear'
      ? tokens.gold
      : (color ?? (characterKey ? laneColor(theme, characterKey) : tokens.gold))
  return (
    <Row
      indent={!!characterKey}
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
                '@container (max-width: 15px)': { display: 'none' },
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

/* ---------- the moment's readout ---------- */

const readoutLabelSx = {
  fontSize: 11.5,
  color: 'text.secondary',
  whiteSpace: 'nowrap',
} as const

/**
 * The pointed (else the pinned) moment in one line: its time, who is on the field, the enemy's
 * auras, the team's stacks, the hit there and the damage up to it
 */
function Readout({
  store,
  pin,
  sim,
  tracks,
  teamData,
  hitAt,
  damage,
  cumulative,
  total,
  brief,
  panel,
  energy,
  onUnpin,
}: {
  store: MomentStore
  /** Each member's Energy: the pointed lane's member's, beside the time */
  energy?: TimelineEnergy
  /**
   * The moment's panel is open under the strip (the writer, pinned): pointing at nothing else,
   * the readout leaves the moment to it (its time, hit and enemy) and keeps the damage so far
   */
  panel?: boolean
  /**
   * In the detailed window, where the moment's panel shows the rest: only whether a moment is
   * pinned, and the damage so far
   */
  brief?: boolean
  pin: TimelinePin | undefined
  sim: SimulationResult
  /** The team's own stacks (the Polestar Field's…) */
  tracks: TimelineTrack[]
  teamData: TeamData | undefined
  hitAt: (moment: Moment) => SimHit | undefined
  damage?: (hit: SimHit) => number | undefined
  cumulative: { t: number; total: number }[]
  total: number
  onUnpin: () => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const pointed = useMoment(store)
  // (a touch screen has no pointer to hover with)
  const touch = useMediaQuery('(hover: none)')
  const moment = pointed ?? (pin ? { frame: pin.frame } : undefined)
  const hint = (
    <Typography noWrap sx={{ ...readoutLabelSx, ml: 0.5, minWidth: 0 }}>
      {touch
        ? t('teamOpt.timeline.hintTouch', 'Tap a moment to pin it')
        : t(
            'teamOpt.timeline.hintKeys',
            'Point at a moment · click to pin it · ← → from hit to hit'
          )}
    </Typography>
  )
  // (as tall as the readout that replaces it on pointing: the timeline under it never moves)
  if (!moment)
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          flex: 1,
          height: 28,
        }}
      >
        {hint}
      </Box>
    )
  const hit = pointed ? hitAt(pointed) : pin?.hit
  const frame = hit && pointed ? hit.t : moment.frame
  const lane = pointed?.lane
  const gauge = lane && energy?.gauges[lane]
  const laneEnergy = lane && gauge && (
    <EnergyReadout characterKey={lane} gauge={gauge} frame={frame} />
  )
  const soFar = damage && total > 0 && (
    <Typography noWrap sx={{ ...readoutLabelSx, ...numSx, flexShrink: 0 }}>
      {t('teamOpt.timeline.soFar', {
        defaultValue: '{{damage}} so far · {{percent}}%',
        damage: formatDamage(damageUntil(cumulative, frame)),
        percent: Math.round((damageUntil(cumulative, frame) / total) * 100),
      })}
    </Typography>
  )
  const unpin = pin && (
    <Tooltip title={t('teamOpt.timeline.unpin', 'Unpin')}>
      <IconButton
        size="small"
        onClick={onUnpin}
        aria-label={t('teamOpt.timeline.unpin', 'Unpin')}
        sx={{ p: 0.375, color: 'primary.main', ...focusSx }}
      >
        <PushPinOutlinedIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Tooltip>
  )
  if (panel && !pointed)
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 1.5,
          minWidth: 0,
          flex: 1,
          height: 28,
        }}
      >
        {hint}
        <Box sx={{ flexGrow: 1 }} />
        {soFar}
      </Box>
    )
  if (brief)
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 1.5,
          minWidth: 0,
          flex: 1,
          height: 28,
        }}
      >
        {laneEnergy}
        {pin ? (
          <Typography noWrap sx={{ ...readoutLabelSx, ml: 0.5 }}>
            {t('teamOpt.timeline.pinnedAt', {
              defaultValue: 'Pinned at {{seconds}} s',
              seconds: seconds(pin.frame - sim.start),
            })}
          </Typography>
        ) : (
          !laneEnergy && hint
        )}
        <Box sx={{ flexGrow: 1 }} />
        {soFar}
        {unpin}
      </Box>
    )
  const onField = hit?.onField ?? onFieldAt(sim, frame)
  const auras = aurasAt(sim, frame)
  const d = hit && damage?.(hit)
  return (
    <Box
      aria-live="off"
      sx={{
        display: 'flex',
        alignItems: 'center',
        // (one line, always as tall as the hint it replaces: the chart under it never moves;
        // what does not fit is cut, the detailed view has the rest)
        flexWrap: 'nowrap',
        columnGap: 1.5,
        minWidth: 0,
        flex: 1,
        height: 28,
        overflow: 'hidden',
      }}
    >
      <Typography
        sx={{
          fontSize: 14,
          fontWeight: 650,
          minWidth: 58,
          whiteSpace: 'nowrap',
          color: pointed ? 'text.primary' : 'primary.main',
          ...numSx,
        }}
      >
        {seconds(frame - sim.start)} s
      </Typography>
      {laneEnergy}
      {onField && (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}
        >
          <MemberAvatar characterKey={onField} size={18} />
          <Typography noWrap sx={{ fontSize: 12.5, fontWeight: 600 }}>
            <CharacterName characterKey={onField} gender={gender} />
          </Typography>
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
      {tracks
        .filter((x) => x.kind === 'steps')
        .map((track) => (
          <ReadoutTrack
            key={track.key}
            track={track}
            teamData={teamData}
            frame={frame}
          />
        ))}
      {hit && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          <Box
            sx={(theme) => ({
              width: 8,
              height: 8,
              borderRadius: 999,
              flexShrink: 0,
              bgcolor: laneColor(theme, hit.characterKey),
            })}
          />
          <Typography
            noWrap
            sx={{ fontSize: 12.5, fontWeight: 600, minWidth: 0 }}
          >
            <HitLabel
              label={hit.label}
              data={teamData?.[hit.characterKey]?.target}
              path={hit.path}
            />
          </Typography>
          {d !== undefined && (
            <Typography sx={{ fontSize: 12.5, fontWeight: 650, ...numSx }}>
              {formatDamage(d, true)}
            </Typography>
          )}
        </Box>
      )}
      <Box sx={{ flexGrow: 1 }} />
      {soFar}
      {unpin}
    </Box>
  )
}

/** The pointed member's Energy then, out of its full gauge */
function EnergyReadout({
  characterKey,
  gauge,
  frame,
}: {
  characterKey: CharacterKey
  gauge: EnergyGauge
  frame: number
}) {
  return (
    <Box
      sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}
    >
      <MemberAvatar characterKey={characterKey} size={18} />
      <Box
        sx={(theme) => {
          const color = laneColor(theme, characterKey)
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
        <BoltIcon />
        {energyFigure(energyAt(gauge, frame))}
        <Box component="span" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          /{gauge.capacity}
        </Box>
      </Box>
    </Box>
  )
}

function ReadoutTrack({
  track,
  teamData,
  frame,
}: {
  track: TimelineTrack
  teamData: TeamData | undefined
  frame: number
}) {
  const info = useTrackInfo(track, teamData)
  const shortName = useShortName()
  const value = trackTextAt(track, frame)
  return (
    <Box
      sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, minWidth: 0 }}
    >
      <Typography noWrap component="span" sx={readoutLabelSx}>
        <Suspense fallback="…">{shortName(track, info)}</Suspense>
      </Typography>
      <Box
        component="span"
        sx={{
          fontSize: 12.5,
          fontWeight: 650,
          color: value ? 'text.primary' : 'text.disabled',
          ...numSx,
        }}
      >
        {value || '–'}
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
  pinned,
  roomy,
  members,
  sim,
  tracks,
  teamData,
  stats,
  effects,
  damage,
  onUnpin,
  children,
}: {
  /** In the detailed window: more room in each card */
  roomy?: boolean
  frame: number
  hit: SimHit | undefined
  pinned: boolean
  members: CharacterKey[]
  sim: SimulationResult
  tracks: TimelineTrack[]
  teamData: TeamData | undefined
  stats?: Partial<Record<CharacterKey, MomentStat[]>>
  effects?: MomentEffects
  damage?: (hit: SimHit) => number | undefined
  onUnpin: () => void
  children?: ReactNode
}) {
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
        minWidth: 0,
        borderRadius: 1.5,
        border: `1px solid ${pinned ? alpha(tokens.gold, 0.35) : theme.palette.divider}`,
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
            color: pinned ? 'primary.main' : 'text.primary',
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
              maxWidth: '100%',
              overflow: 'hidden',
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
        <Box sx={{ flexGrow: 1 }} />
        {pinned && (
          <Tooltip title={t('teamOpt.timeline.unpin', 'Unpin')}>
            <IconButton
              size="small"
              onClick={onUnpin}
              aria-label={t('teamOpt.timeline.unpin', 'Unpin')}
              sx={{ p: 0.5, ...quickSx, ...focusSx }}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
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
                      borderRadius: 1,
                      fontSize: 10.5,
                      fontWeight: 650,
                      lineHeight: '18px',
                      color: laneColor(theme, characterKey),
                      bgcolor: alpha(laneColor(theme, characterKey), 0.14),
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
            bgcolor: characterKey
              ? laneColor(theme, characterKey)
              : tokens.gold,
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
                ? alpha(laneColor(theme, characterKey), quiet ? 0.35 : 0.85)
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
  borderRadius: 1,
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
