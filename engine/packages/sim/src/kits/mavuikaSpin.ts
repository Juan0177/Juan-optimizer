import type { SimContext } from '../types'
import {
  BIKE_FINISHER_HITLAG,
  clock,
  type MavuikaState,
  settle,
} from './mavuikaState'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/mavuika, main as of 2026-11-10. */

/** A turn of the Flamestrider's spin, and a turn's quarters from straight ahead (gcsim's charge.go) */
export const SPIN = 45
const SPIN_QUARTERS = [9, 7, 15, 14]
/** Its first hit, the least between two (0.68 s in the game files), and its shortest and longest */
const SPIN_HIT = 34
const SPIN_ICD = 42
const SPIN_MIN = 50
const SPIN_MAX = 375

/**
 * The Flamestrider's Charged Attack on the target (gcsim's charge.go), in frames from now: `count`
 * hits, the finisher's and the next Normal Attack. The spin is `at` frames in: a windup skipped, or
 * the last hit of one that goes on (`spinning`), and has `left` more frames of Nightsoul. Fewer hits:
 * it ran out of it. None out of the spin's reach
 */
export function bikeChargeTiming(
  target: { radius: number; distance: number },
  {
    at,
    spinning = false,
    count = 1,
    final = false,
    left = SPIN_MAX,
  }: {
    at: number
    spinning?: boolean
    count?: number
    final?: boolean
    left?: number
  }
) {
  const { radius: r, distance: d } = target
  if (d + r <= 1 || d - r >= 7) return undefined
  const angleFrame = (degrees: number) => {
    const angle = (degrees + 360) % 360
    const quadrant = Math.floor(angle / 90)
    const quarter = 3 - quadrant
    const frames = SPIN_QUARTERS[quarter]
    const before = SPIN_QUARTERS.slice(0, quarter).reduce((a, b) => a + b, 0)
    return (
      Math.max(0, before - 1) +
      Math.round(frames - ((angle - quadrant * 90) * frames) / 90)
    )
  }
  const theta =
    (Math.acos(
      Math.max(-1, Math.min(1, (16 + d * d - (3 + r) ** 2) / (8 * d)))
    ) *
      180) /
    Math.PI
  const start = angleFrame(90 + theta)
  const end = angleFrame(90 - theta)
  const covers = (frame: number) =>
    r - d > 1 ||
    (start <= end
      ? frame >= start && frame <= end
      : frame >= start || frame <= end)
  const nextHit = (frame: number) => {
    while (!covers(frame % SPIN)) frame++
    return frame
  }
  const most = Math.min(SPIN_MAX, Math.max(spinning ? 0 : SPIN_MIN, at + left))
  const hits: number[] = []
  let hit = nextHit(spinning ? at + SPIN_ICD : SPIN_HIT)
  while (hits.length < count && hit <= most) {
    hits.push(hit)
    hit = nextHit(hit + SPIN_ICD)
  }
  const last = hits.length < count ? most : hits[count - 1]
  // The finisher can't start while the Flamestrider is behind her, nor before the shortest spin.
  // KQM's C3F holds on past the third hit, so it comes a turn later (72 of its database's 74 write
  // charge:3, charge[hold=6], charge[final=1]); its C2F lets go at once
  const over = last + 1 + (final && last > 2 * SPIN && last < 3 * SPIN ? 6 : 0)
  const turn = over % SPIN
  const wait = turn < 10 ? 10 - turn : turn >= 35 ? 55 - turn : 0
  const finisher = Math.max(SPIN_MIN, over + wait) - at
  return {
    hits: hits.map((frame) => frame - at),
    last,
    finisher,
    final: finisher + 45,
    normal: finisher + 74 + BIKE_FINISHER_HITLAG,
  }
}

/** How long her Nightsoul lasts on a spin from now, `SPIN_MAX` frames at most */
export function spinLeft(ctx: SimContext, state: MavuikaState) {
  const now = clock(ctx)
  const lasts = (frames: number) => {
    const s = { ...state, spinUntil: now + SPIN_MAX }
    settle(s, now + frames, ctx.constellation('Mavuika'))
    return s.blessing
  }
  if (lasts(SPIN_MAX)) return SPIN_MAX
  let left = 0
  while (lasts(left + 1)) left++
  return left
}
