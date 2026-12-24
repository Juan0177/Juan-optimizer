import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimBuffWindow, SimHit } from './types'

/** A buff's key: its owner and path (`sameRef` as one string) */
export const refKey = (a: { owner: string; path: string[] }) =>
  `${a.owner}|${a.path.join('.')}`

const windowKeys = new WeakMap<SimBuffWindow, string>()
/** `refKey` of a window, made once: a play reads each of its thousands several times */
export const windowKey = (window: SimBuffWindow) => {
  let key = windowKeys.get(window)
  if (key === undefined) windowKeys.set(window, (key = refKey(window)))
  return key
}

/** The same buff: its owner and path */
export const sameRef = (
  a: { owner: string; path: string[] },
  b: { owner: string; path: string[] }
) =>
  a.owner === b.owner &&
  (a.path === b.path ||
    (a.path.length === b.path.length &&
      a.path.every((part, i) => part === b.path[i])))

/** A buff's state from its windows on at a moment ('' when none is) */
export function windowsValue(path: string[], on: SimBuffWindow[]) {
  if (!on.length) return ''
  // stacking windows (e.g. Columbina's A1, one per Gravity Interference): the count
  if (
    on.every((w) => w.value === '1') &&
    (path[1]?.toLowerCase().includes('stack') ||
      on.some((w) => w.max !== undefined))
  )
    return `${Math.min(Math.max(...on.map((w) => w.max ?? 3)), on.length)}`
  return on.reduce((latest, w) => (w.start >= latest.start ? w : latest)).value
}

/** A window's end for a member: its own, lengthened by its hitlag */
export type WindowEnd = (window: SimBuffWindow, member: CharacterKey) => number

/** A buff's state at one frame, from its windows (`windowReader`: for many) */
export const windowsValueAt = (
  path: string[],
  windows: SimBuffWindow[],
  endAt: WindowEnd,
  { t, characterKey }: Pick<SimHit, 't' | 'characterKey'>
) =>
  windowsValue(
    path,
    windows.filter(
      (w) =>
        w.start <= t &&
        (!w.recipient || w.recipient === characterKey) &&
        t < endAt(w, characterKey)
    )
  )

// Snapshots read frames out of order. Index only completed windows, including the recipient's hitlag.
export function windowReader(
  path: string[],
  windows: SimBuffWindow[] | undefined,
  endAt: WindowEnd
): (at: Pick<SimHit, 't' | 'characterKey'>) => string {
  if (!windows) return () => ''
  if (windows.length === 1) {
    const [w] = windows
    const value = windowsValue(path, windows)
    return ({ t, characterKey }) =>
      w.start <= t &&
      t < endAt(w, characterKey) &&
      (!w.recipient || w.recipient === characterKey)
        ? value
        : ''
  }
  const perMember = windows.some((w) => w.recipient || w.hitlag === 'recipient')
  const build = (member: CharacterKey) => {
    // Stable start order preserves the last write when two windows open together.
    const sorted = windows
      .filter((w) => !w.recipient || w.recipient === member)
      .sort((a, b) => a.start - b.start)
    const ends = sorted.map((w) => endAt(w, member))
    let max = Number.NEGATIVE_INFINITY
    const through = ends.map((end) => (max = Math.max(max, end)))
    let from = Number.POSITIVE_INFINITY
    let until = Number.NEGATIVE_INFINITY
    let value = ''
    return (t: number) => {
      if (t >= from && t < until) return value
      let lo = 0,
        hi = sorted.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (sorted[mid].start <= t) lo = mid + 1
        else hi = mid
      }
      from = t
      until = sorted[lo]?.start ?? Number.POSITIVE_INFINITY
      const on: SimBuffWindow[] = []
      for (let i = lo - 1; i >= 0 && through[i] > t; i--)
        if (ends[i] > t) {
          on.push(sorted[i])
          until = Math.min(until, ends[i])
        }
      value = windowsValue(path, on.reverse())
      return value
    }
  }
  const readers = new Map<CharacterKey | undefined, ReturnType<typeof build>>()
  return ({ t, characterKey }) => {
    const key = perMember ? characterKey : undefined
    let read = readers.get(key)
    if (!read) readers.set(key, (read = build(characterKey)))
    return read(t)
  }
}

/** A hitlag window's end so far, and the enemy's pause read last (`extendHitlagEnd`) */
export type HitlagEnd = { end: number; enemyPauseEnd: number }

/**
 * A hitlag window's end for a character: lengthened by the pauses in it, read in order from the
 * `from`th (the character's own, or the enemy's for an enemy window). Updates `at` and returns it
 */
export function extendHitlagEnd(
  window: SimBuffWindow,
  character: CharacterKey,
  pauses: readonly Pick<
    SimHit,
    'characterKey' | 't' | 'animationPause' | 'enemyAnimationPause'
  >[],
  from: number,
  at: HitlagEnd
) {
  for (let i = from; i < pauses.length; i++) {
    const pause = pauses[i]
    if (
      (window.hitlag === 'enemy' || pause.characterKey === character) &&
      pause.t >= window.start &&
      pause.t < at.end
    ) {
      if (window.hitlag === 'enemy') {
        const next =
          pause.t + (pause.enemyAnimationPause ?? pause.animationPause ?? 0)
        at.end += Math.max(0, next - Math.max(pause.t, at.enemyPauseEnd))
        at.enemyPauseEnd = Math.max(at.enemyPauseEnd, next)
      } else at.end += pause.animationPause ?? 0
    }
  }
  return at
}
