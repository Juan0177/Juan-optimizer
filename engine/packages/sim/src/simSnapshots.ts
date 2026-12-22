import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { HitlagEnd } from './buffWindows'
import { extendHitlagEnd, windowsValue } from './buffWindows'
import { refKey } from './rotationAttacks'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type {
  SimBuffOwner,
  SimBuffWindow,
  SimHit,
  TalentIndices,
} from './types'

/**
 * The buff states a calculation reads at a frame (`snapshotAt`), indexed as windows and hits
 * come in. A team with tracked HP calculates at every HP check (Furina's Salon drains, a
 * healer's ticks: thousands a rotation), and building every buff's state from all the windows
 * and hits each time was most of its play (seconds). The same states, in the same order, as
 * `buffStates` reads them: the windows' buffs, then those only hits' own states name.
 */
export type SnapshotRef = {
  owner: SimBuffOwner
  path: string[]
  windows: SimBuffWindow[]
}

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

  const windowRefs = new Map<string, SnapshotRef>()
  const stateRefs = new Map<string, SnapshotRef>()
  let windowsIndexed = 0
  let hitsIndexed = 0
  const indexStates = (hit: SimHit) => {
    for (const s of hit.states ?? []) {
      if (s.path[1]?.startsWith('_')) continue
      const key = refKey(s)
      if (!windowRefs.has(key) && !stateRefs.has(key))
        stateRefs.set(key, { owner: s.owner, path: s.path, windows: [] })
    }
  }
  /** Each hitlag window's end for a character so far: the pauses read, continued from there */
  const hitlagEnds = new WeakMap<
    SimBuffWindow,
    Map<CharacterKey, HitlagEnd & { base: number; read: number }>
  >()
  const snapshotEnd = (w: SimBuffWindow, character: CharacterKey) => {
    if (!w.hitlag) return w.end
    let byCharacter = hitlagEnds.get(w)
    if (!byCharacter) hitlagEnds.set(w, (byCharacter = new Map()))
    let known = byCharacter.get(character)
    // (a window ended early again: its pauses read anew)
    if (!known || known.base !== w.end)
      byCharacter.set(
        character,
        (known = { base: w.end, read: 0, end: w.end, enemyPauseEnd: -1 })
      )
    // (every hit is a pause, as a calculation's snapshot reads them; the last one may still be
    // landing, but its pause is set as it lands, before anything calculates)
    extendHitlagEnd(w, character, hits, known.read, known)
    known.read = hits.length
    return known.end
  }
  /** `sheets`: only these sheets' states */
  const snapshotAt = (
    t: number,
    member: CharacterKey,
    sheets?: ReadonlySet<string>
  ) => {
    for (; windowsIndexed < windows.length; windowsIndexed++) {
      const w = windows[windowsIndexed]
      if (w.path[1]?.startsWith('_')) continue
      const key = refKey(w)
      let ref = windowRefs.get(key)
      if (!ref) {
        ref = { owner: w.owner, path: w.path, windows: [] }
        stateRefs.delete(key)
        windowRefs.set(key, ref)
      }
      ref.windows.push(w)
    }
    // (the last hit may still be landing: the kits give it states as it lands, read again)
    for (; hitsIndexed < hits.length - 1; hitsIndexed++)
      indexStates(hits[hitsIndexed])
    if (hits.length) indexStates(hits[hits.length - 1])
    const states: { owner: SimBuffOwner; path: string[]; value: string }[] = []
    for (const refs of [windowRefs, stateRefs])
      for (const ref of refs.values()) {
        if (sheets && !sheets.has(ref.path[0])) continue
        const on: SimBuffWindow[] = []
        for (const w of ref.windows)
          if (
            w.start <= t &&
            t < snapshotEnd(w, member) &&
            (!w.recipient || w.recipient === member)
          )
            on.push(w)
        states.push({
          owner: ref.owner,
          path: ref.path,
          value: windowsValue(ref.path, on),
        })
      }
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
          (sheets) => snapshotAt(t, member, sheets).states,
          live.onField
        )
      : calculate(member, path, snapshotAt(t, member).states, live.onField)
  }

  return {
    calculateAt,
    snapshotAt,
  }
}

export type SimSnapshots = ReturnType<typeof createSimSnapshots>
