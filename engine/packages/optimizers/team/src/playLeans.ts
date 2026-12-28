/**
 * What the rotation itself gains by a member's stat (a heal's or a drain's share of Max HP, a
 * talent that starts below half of it), in log damage: a line between `gains`, each `step` more of
 * it than the team it was measured at has, from the least to the most
 */
export interface PlayLean {
  /** The stats it is made of, and how much each counts */
  from: readonly (readonly [stat: number, times: number])[]
  /** How much of it that team has */
  at: number
  step: number
  gains: readonly number[]
}

/** A member's stat that a play may answer to */
export interface PlayProbe<M extends string = string>
  extends Pick<PlayLean, 'from' | 'at' | 'step'> {
  member: M
  stat: string
}

/** The least that is left open of what a play does with other builds, in log damage */
const LEAST_OPEN = 0.001
/**
 * How much more than it is told to a team may do in its own play, in log damage: `most` in a single
 * play, where a hit is just in or out of a buff; the average of many (`samples`) has a part of that
 */
export const openIn = (most: number, samples: number) =>
  Math.max(most / samples, LEAST_OPEN)

/** A step of a stat, as a share of the most a piece gives */
const STEP = 0.6
/** Steps each way a play is asked at */
const ENDS = 2
/** Gains (in log damage) below this count for nothing, and from this on more points are asked */
const LEAST = 3e-4
const CLOSER = 4e-3

/**
 * The stats a play read that pieces give, where a team has `stats`. `given`: where a stat is, and
 * the most a piece gives of it (none: no piece does)
 */
export function probesOf<M extends string>(
  reads: readonly { member: M; stat: string; base?: number }[],
  stats: Float64Array,
  given: (read: {
    member: M
    stat: string
  }) => { column: number; most: number } | undefined
): PlayProbe<M>[] {
  const probes = new Map<string, PlayProbe<M>>()
  for (const { base, member, stat } of reads) {
    const own = given({ member, stat })
    if (!own) continue
    // (Max HP: a share of the base and a flat amount are one stat to the play)
    const isFlat = !!base && !stat.endsWith('_')
    const times = isFlat ? 1 / base : 1
    const asked = isFlat ? `${stat}_` : stat
    const name = `${member}|${asked}`
    const { from = [], at = 0, step = 0 } = probes.get(name) ?? {}
    probes.set(name, {
      member,
      stat: asked,
      from: [...from, [own.column, times]],
      at: at + stats[own.column] * times,
      step: Math.max(step, own.most * times * STEP),
    })
  }
  return [...probes.values()]
}

/**
 * The stats a play answers to: all of them at once first, then each of them if that shows something
 * (most of them do then). `gainWith`: the log damage gained when each has `times` steps more.
 */
export function measureLeans<P extends PlayProbe>(
  probes: readonly P[],
  gainWith: (probes: readonly P[], times: number) => number
): PlayLean[] {
  /** (a stat no piece worn gives cannot go lower) */
  const canFall = ({ at, step }: P) => at >= step / 2
  /** What the least and the most of these stats asked gain (none: next to nothing) */
  const endsOf = (list: readonly P[]) => {
    const falling = list.filter(canFall)
    const low = falling.length ? gainWith(falling, -ENDS) : 0
    const high = gainWith(list, ENDS)
    const most = Math.max(Math.abs(low), Math.abs(high))
    return most < LEAST ? undefined : { low, high, most }
  }
  const all = probes.length ? endsOf(probes) : undefined
  if (!all) return []
  return probes.flatMap((probe) => {
    const ends = probes.length > 1 ? endsOf([probe]) : all
    if (!ends) return []
    const { high, low, most } = ends
    const { from, at, step } = probe
    if (most < CLOSER)
      return { from, at, step: ENDS * step, gains: [low, 0, high] }
    const raw = [
      low,
      canFall(probe) ? gainWith([probe], -1) : 0,
      0,
      gainWith([probe], 1),
      high,
    ]
    // (a hit just in or out of a window by a little HP: told from the trend by its neighbours)
    const smooth = raw.map((x, i) =>
      i && i < raw.length - 1 ? (raw[i - 1] + 2 * x + raw[i + 1]) / 4 : x
    )
    return { from, at, step, gains: smooth.map((x) => x - smooth[ENDS]) }
  })
}

/** How much of its stat a lean's table goes over */
export const spanOf = ({ gains, step }: PlayLean) => (gains.length - 1) * step
/** How much of a lean's stat `stats` have */
export const amountIn = ({ from }: PlayLean, stats: Float64Array) => {
  let amount = 0
  for (let j = 0; j < from.length; j++) amount += stats[from[j][0]] * from[j][1]
  return amount
}
/** How much more of a lean's stat `stats` have than the team it was measured at, in its table */
const placeIn = (lean: PlayLean, stats: Float64Array) =>
  (amountIn(lean, stats) - lean.at) / lean.step + (lean.gains.length - 1) / 2

/** What a play gains by these stats, in log damage */
export function leanAt(leans: readonly PlayLean[], stats: Float64Array) {
  let sum = 0
  for (let i = 0; i < leans.length; i++) {
    const { gains } = leans[i]
    const last = gains.length - 1
    const place = Math.max(0, Math.min(last, placeIn(leans[i], stats)))
    const below = Math.min(last - 1, Math.floor(place))
    sum += gains[below] + (place - below) * (gains[below + 1] - gains[below])
  }
  return sum
}

/** How much that changes with each stat (`add`) */
export function leanSlopes(
  leans: readonly PlayLean[],
  stats: Float64Array,
  add: (stat: number, slope: number) => void
) {
  for (const lean of leans) {
    const { from, gains, step } = lean
    const place = placeIn(lean, stats)
    if (!(place >= 0 && place < gains.length - 1)) continue
    const below = Math.floor(place)
    const slope = (gains[below + 1] - gains[below]) / step
    if (slope) for (const [stat, times] of from) add(stat, slope * times)
  }
}
