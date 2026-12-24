import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { HitlagEnd, WindowEnd } from './buffWindows'
import { extendHitlagEnd, refKey, windowKey, windowsValue } from './buffWindows'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type {
  SimBuffOwner,
  SimBuffWindow,
  SimHit,
  SimSnapshot,
  TalentIndices,
} from './types'

/**
 * A buff whose state a calculation reads at a frame (`snapshotAt`), indexed as windows and hits
 * come in. A team with tracked HP calculates at every HP check (Furina's Salon drains, a
 * healer's ticks: thousands a rotation), and building every buff's state from all the windows
 * and hits each time was most of its play (seconds).
 */
type SnapshotRef = {
  owner: SimBuffOwner
  path: string[]
  /** Its place among the buffs */
  place: number
  /** All its windows, and those of them not over for good */
  all: SnapshotWindow[]
  windows: SnapshotWindow[]
  /** Its states so far, by value: every snapshot shares them */
  states: Map<string, SharedState>
}
type SharedState = { state: BuffState; id: number }
type SnapshotWindow = {
  window: SimBuffWindow
  /** The first hit that is not from before it */
  from: number
  /** A hitlag window's end for each character so far (`characterIds`), and the pauses read for it */
  ends: (HitlagEnd & { base: number; read: number; settled: number })[]
}
type BuffState = NonNullable<SimSnapshot['states']>[number]

const snapshotRefs = new WeakMap<
  readonly BuffState[],
  readonly Pick<SnapshotRef, 'owner' | 'path'>[]
>()
/**
 * The buffs a whole snapshot's states are of, place by place (undefined: not a snapshot's). One
 * list for all of a simulation's: a later snapshot has more of them.
 */
export const refsOfSnapshot = (states: readonly BuffState[]) =>
  snapshotRefs.get(states)

/**
 * A window is over for good this many frames past its end: a blessing's is lengthened on its last
 * frame, a hit may count from a few frames before the latest
 */
const OVER_MARGIN = 60

const TALENT_INDEX = new Map<string, keyof TalentIndices>([
  ['autoIndex', 'auto'],
  ['skillIndex', 'skill'],
  ['burstIndex', 'burst'],
])

/**
 * What the team's stats are at a frame: the buff windows and states each member has then, indexed
 * as the simulation goes
 */
export function createSimSnapshots(
  timeline: SimTimeline,
  {
    calculate,
    talents,
  }: {
    calculate: SimulationRequest['calculate']
    talents?: SimulationRequest['talents']
  }
) {
  const { hits, live, windows } = timeline

  /** The buffs so far, as they came up in windows and in the hits' own states */
  const refs: SnapshotRef[] = []
  const byKey = new Map<string, SnapshotRef>()
  const refOf = (key: string, { owner, path }: Omit<BuffState, 'value'>) => {
    let ref = byKey.get(key)
    if (!ref) {
      ref = {
        owner,
        path,
        place: refs.length,
        all: [],
        windows: [],
        states: new Map(),
      }
      byKey.set(key, ref)
      refs.push(ref)
    }
    return ref
  }
  let windowsIndexed = 0
  let hitsIndexed = 0
  const indexStates = (hit: SimHit) => {
    for (const s of hit.states ?? [])
      if (!s.path[1]?.startsWith('_')) refOf(refKey(s), s)
  }
  let stateIds = 0
  const stateOf = (ref: SnapshotRef, value: string) => {
    let known = ref.states.get(value)
    if (!known) {
      const { owner, path } = ref
      known = { state: { owner, path, value }, id: ++stateIds }
      ref.states.set(value, known)
    }
    return known
  }
  /** The lists of states so far, by their states' numbers: equal ones are one object */
  const lists = new Map<number, BuffState[]>()
  const listOf = (known: readonly SharedState[]) => {
    let hash = 0
    for (const { id } of known) hash = (Math.imul(hash, 31) + id) | 0
    const same = lists.get(hash)
    if (
      same?.length === known.length &&
      same.every((state, i) => state === known[i].state)
    )
      return same
    const list = known.map(({ state }) => state)
    if (!same) lists.set(hash, list)
    return list
  }
  const characterIds = new Map<CharacterKey, number>()
  /** The hits' latest time so far, and how many came with an earlier one than a hit before them */
  let hitsTimed = 0
  let latestHit = Number.NEGATIVE_INFINITY
  let outOfOrder = 0
  /** The pauses of the hits before each one, added up: a hitlag window is lengthened by no more */
  const paused = [0]
  /** The latest end of the windows left out as over */
  let overUntil = Number.NEGATIVE_INFINITY
  const isOver = ({ window: w, from }: SnapshotWindow, t: number) => {
    const end = w.hitlag
      ? w.end + paused[paused.length - 1] - paused[from]
      : w.end
    if (end + OVER_MARGIN > t) return false
    overUntil = Math.max(overUntil, end)
    return true
  }
  /** A hitlag window's end for a character, by the pauses so far */
  const lengthened = (
    { window: w, from, ends }: SnapshotWindow,
    character: CharacterKey,
    id: number
  ) => {
    let known = ends[id]
    // (a window ended early again: its pauses read anew)
    if (!known || known.base !== w.end)
      known = ends[id] = {
        base: w.end,
        read: from,
        end: w.end,
        enemyPauseEnd: -1,
        settled: -1,
      }
    // (over before the latest hit: no later one lengthens it, unless one comes out of order)
    if (known.settled !== outOfOrder) {
      // (every hit is a pause, as a calculation's snapshot reads them; the last one may still be
      // landing, but its pause is set as it lands, before anything calculates)
      extendHitlagEnd(w, character, hits, known.read, known)
      known.read = hits.length
      if (known.end <= latestHit) known.settled = outOfOrder
    }
    return known.end
  }
  const isOn = (
    own: SnapshotWindow,
    character: CharacterKey,
    id: number,
    t: number
  ) => {
    const { window: w } = own
    if (w.start > t || (w.recipient && w.recipient !== character)) return false
    // (pauses only lengthen it)
    if (t < w.end || !w.hitlag) return t < w.end
    return t < lengthened(own, character, id)
  }
  const idOf = (character: CharacterKey) => {
    let id = characterIds.get(character)
    if (id === undefined) characterIds.set(character, (id = characterIds.size))
    return id
  }
  const byWindow = new Map<SimBuffWindow, SnapshotWindow>()
  /** Take in the hits and windows that came since */
  const update = () => {
    for (; hitsTimed < hits.length; hitsTimed++) {
      const {
        t: landed,
        animationPause = 0,
        enemyAnimationPause = 0,
      } = hits[hitsTimed]
      paused.push(
        paused[hitsTimed] + Math.max(animationPause, enemyAnimationPause)
      )
      if (landed < latestHit) {
        outOfOrder++
        // (its pause may lengthen one that was over)
        for (const ref of refs) ref.windows = [...ref.all]
      } else latestHit = landed
    }
    for (; windowsIndexed < windows.length; windowsIndexed++) {
      const w = windows[windowsIndexed]
      if (w.path[1]?.startsWith('_')) continue
      const ref = refOf(windowKey(w), w)
      let from = outOfOrder ? 0 : hits.length
      while (from > 0 && hits[from - 1].t >= w.start) from--
      const added = { window: w, from, ends: [] }
      ref.all.push(added)
      ref.windows.push(added)
      byWindow.set(w, added)
    }
  }
  /** A window's end for a character so far, lengthened by its hitlag */
  const endAt: WindowEnd = (window, character) => {
    if (!window.hitlag) return window.end
    update()
    const own = byWindow.get(window)
    return own
      ? lengthened(own, character, idOf(character))
      : extendHitlagEnd(window, character, hits, 0, {
          end: window.end,
          enemyPauseEnd: -1,
        }).end
  }
  /** `sheets`: only these sheets' states; `own`: states that no window tells */
  const snapshotAt = (
    t: number,
    member: CharacterKey,
    {
      sheets,
      own,
    }: { sheets?: ReadonlySet<string>; own?: readonly BuffState[] } = {}
  ) => {
    update()
    const id = idOf(member)
    // (the last hit may still be landing: the kits give it states as it lands, read again)
    for (; hitsIndexed < hits.length - 1; hitsIndexed++)
      indexStates(hits[hitsIndexed])
    if (hits.length) indexStates(hits[hits.length - 1])
    const known: SharedState[] = []
    // (an earlier frame than the windows left out)
    const everything = t < overUntil
    for (const ref of refs) {
      if (sheets && !sheets.has(ref.path[0])) continue
      let on: SimBuffWindow[] | undefined
      let over = false
      for (const w of everything ? ref.all : ref.windows)
        if (isOn(w, member, id, t)) {
          if (on) on.push(w.window)
          else on = [w.window]
        } else if (!everything && isOver(w, t)) over = true
      if (over) ref.windows = ref.windows.filter((w) => !isOver(w, t))
      known.push(stateOf(ref, on ? windowsValue(ref.path, on) : ''))
    }
    for (const state of own ?? []) {
      const ref = refOf(refKey(state), state)
      known[ref.place] = stateOf(ref, state.value)
    }
    const states = listOf(known)
    if (!sheets) snapshotRefs.set(states, refs)
    return { t, onField: live.onField, states }
  }
  const calculateAt = (t: number, member: CharacterKey, path: string[]) => {
    if (!calculate) {
      // (talent levels, the one stat kits read that needs no team stats)
      const talent = path[0] === 'total' && TALENT_INDEX.get(path[1] ?? '')
      return talent && path.length === 2
        ? talents?.[member]?.[talent]
        : undefined
    }
    return calculate.read
      ? calculate.read(
          member,
          path,
          (sheets) => snapshotAt(t, member, { sheets }).states,
          live.onField
        )
      : calculate(member, path, snapshotAt(t, member).states, live.onField)
  }

  return {
    calculateAt,
    snapshotAt,
    endAt,
  }
}

export type SimSnapshots = ReturnType<typeof createSimSnapshots>
