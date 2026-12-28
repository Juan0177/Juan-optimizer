/** The share of the looped rotation its windows cover */
export function cycleShare(windows: [number, number][], seconds: number) {
  if (!(seconds > 0)) return 0
  const covered = windows.reduce((n, [a, b]) => n + Math.max(0, b - a), 0)
  return Math.min(1, covered / seconds)
}

/** Seconds of window between `from` and `to` (fight time, the rotation looped from 0) */
export function cycleCovered(
  windows: [number, number][],
  seconds: number,
  from: number,
  to: number
) {
  if (!(seconds > 0) || !(to > from)) return 0
  const loops = Math.floor(from / seconds)
  let total = 0
  for (let base = loops * seconds; base < to; base += seconds)
    for (const [a, b] of windows) {
      const start = Math.max(from, base + a)
      const end = Math.min(to, base + b)
      if (end > start) total += end - start
    }
  return total
}

/** The first moment at or after `t` inside a window (one rotation, not looped); none: undefined */
export function windowNext(windows: [number, number][], t: number) {
  const next = windows
    .filter(([, end]) => end > t)
    .map(([start]) => Math.max(t, start))
  return next.length ? Math.min(...next) : undefined
}

/** The first moment at or after `t` (fight time) inside a window; none: undefined */
export function cycleNext(
  windows: [number, number][],
  seconds: number,
  t: number
): number | undefined {
  if (!(seconds > 0) || !windows.length) return undefined
  const base = Math.floor(t / seconds) * seconds
  let best: number | undefined
  for (const loop of [0, seconds])
    for (const [a, b] of windows) {
      const start = base + loop + a
      const end = base + loop + b
      if (end <= t) continue
      const at = Math.max(t, start)
      if (best === undefined || at < best) best = at
    }
  return best
}

/** The seconds of a looped window list's gaps (time with none of it) */
function cycleGaps(windows: [number, number][], seconds: number) {
  if (!windows.length) return [seconds]
  const sorted = [...windows].sort((x, y) => x[0] - y[0])
  const gaps: number[] = []
  for (let i = 0; i < sorted.length; i++) {
    const end = sorted[i][1]
    const next =
      i + 1 < sorted.length ? sorted[i + 1][0] : sorted[0][0] + seconds
    if (next > end) gaps.push(next - end)
  }
  return gaps
}

/**
 * The chance that a stretch of `length` seconds, starting at any moment of the looped rotation,
 * meets one of its windows
 */
export function cycleMeets(
  windows: [number, number][],
  seconds: number,
  length: number
) {
  if (!(seconds > 0)) return 0
  if (!windows.length) return 0
  const missed = cycleGaps(windows, seconds).reduce(
    (n, gap) => n + Math.max(0, gap - length),
    0
  )
  return Math.max(0, Math.min(1, 1 - missed / seconds))
}
