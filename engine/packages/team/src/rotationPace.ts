import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  RotationWait,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { FPS, rotationWaits } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { WrittenRotation } from './writtenRotation'

/**
 * How long the rotations counted from a fight's start take, seconds: the first, played with
 * nothing on cooldown, and the ones after it on average. A DPS divides by the average of all.
 */
export interface RotationPace {
  first: number
  loop: number
}

export interface PlayedPace extends RotationPace {
  /** Seconds each member is on the field in the rotations after the first, on average */
  field: Partial<Record<CharacterKey, number>>
  /** What those rotations wait for, each: the longest first */
  waits: RotationWait[]
}

type PacePlay = Pick<
  SimulationResult,
  'rotationStarts' | 'rotationFrames' | 'swaps' | 'actions' | 'stallSpans'
>

/**
 * The pace of a play counted from the fight's start; none for the steady pace, which leaves the
 * first rotations out, or a single rotation
 */
export function rotationPace(
  sim: PacePlay & Pick<SimulationResult, 'samples'>,
  rotations: number,
  members: readonly CharacterKey[] = []
): PlayedPace | undefined {
  if (rotations < 2) return undefined
  const plays: { probability: number; result: PacePlay }[] = sim.samples ?? [
    { probability: 1, result: sim },
  ]
  const pace = { first: 0, loop: 0 }
  const field = new Map(members.map((k) => [k, 0]))
  const stalls: Record<string, number> = {}
  const stallSpans: NonNullable<SimulationResult['stallSpans']> = []
  for (const { probability, result } of plays) {
    const { rotationFrames = [], rotationStarts = [] } = result
    if (
      rotationFrames.length !== rotations ||
      rotationStarts.length !== rotations
    )
      return undefined
    const [first, ...others] = rotationFrames
    const frames = others.reduce((n, f) => n + f, 0)
    const share = probability / FPS / others.length
    pace.first += (probability * first) / FPS
    pace.loop += share * frames
    const start = rotationStarts[1]
    const own = fieldFrames(
      {
        start,
        frames,
        actions: result.actions,
        swaps: result.swaps?.filter((s) => s.start >= start),
      },
      members
    )
    for (const k of members)
      field.set(k, field.get(k)! + share * (own.get(k) ?? 0))
    for (const wait of result.stallSpans ?? []) {
      if (wait.t < start) continue
      stallSpans.push(wait)
      stalls[wait.label] = (stalls[wait.label] ?? 0) + probability * wait.frames
    }
  }
  return {
    ...pace,
    field: Object.fromEntries(field),
    waits: rotationWaits({ stalls, stallSpans }, rotations - 1),
  }
}

/** A written rotation's `rotationPace`, as it was played */
export const writtenPace = (
  { counted }: WrittenRotation,
  members?: readonly CharacterKey[]
) => counted && rotationPace(counted.sim, counted.rotations, members)

function joinedWaits(waits: RotationWait[]) {
  const joined = new Map<string, RotationWait>()
  for (const wait of waits) {
    const known = joined.get(wait.label)
    joined.set(wait.label, {
      ...wait,
      ...known,
      seconds: (known?.seconds ?? 0) + wait.seconds / 2,
    })
  }
  return [...joined.values()].sort((a, b) => b.seconds - a.seconds)
}

/** The pace of a play in two halves of its samples */
export const joinedPaces = (a?: PlayedPace, b?: PlayedPace) =>
  a &&
  b && {
    first: (a.first + b.first) / 2,
    loop: (a.loop + b.loop) / 2,
    field: Object.fromEntries(
      Object.entries(a.field).map(([k, v]) => [
        k,
        (v + (b.field[k as CharacterKey] ?? 0)) / 2,
      ])
    ),
    waits: joinedWaits([...a.waits, ...b.waits]),
  }
