import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimBuffWindow, SimHit } from './types'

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

// Snapshots read frames out of order. Index only completed windows, including the recipient's hitlag.
export function windowReader(
  path: string[],
  windows: SimBuffWindow[] | undefined,
  endAt: (window: SimBuffWindow, character: CharacterKey) => number
) {
  if (!windows) return () => ''
  if (windows.length === 1) {
    const [w] = windows
    const value = windowsValue(path, windows)
    return ({ t, characterKey }: SimHit) =>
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
  return ({ t, characterKey }: SimHit) => {
    const key = perMember ? characterKey : undefined
    let read = readers.get(key)
    if (!read) readers.set(key, (read = build(characterKey)))
    return read(t)
  }
}
