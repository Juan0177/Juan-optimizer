import type { RotationWait } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationProfile } from './rotationProfile'

/** A rotation as a rotation search plays it, with the builds it searches for */
export interface RotationScore {
  dps: number
  /** Seconds per rotation */
  time: number
  /** The Energy Recharge each member needs for it (%), as the ER calculator works it out */
  er: Partial<Record<CharacterKey, number>>
  /** The parser's and the simulation's warnings */
  warnings: string[]
  /** What each rotation waits for to be ready, seconds */
  waits?: RotationWait[]
  /** How it spends its time and damage, member by member */
  profile?: RotationProfile
}

export interface RotationCandidate extends RotationScore {
  text: string
  /**
   * Its DPS with builds that fund its Energy Recharge needs instead of the seed's (`erCost`): the
   * damage stats a lower need frees or a higher one takes. Without a cost, its DPS.
   */
  estimate: number
  /**
   * Timing-jitter-averaged estimate (`verify`), when checked: rotations that only win on a narrow
   * frame boundary or phase alignment drop here instead of winning the hill climb.
   */
  robustEstimate?: number
}

/** The ranking value of a candidate: its jitter-verified estimate when checked, else its estimate */
export const candidateRank = (c: RotationCandidate) =>
  c.robustEstimate ?? c.estimate

/** Two rotations that play the same: the same DPS, time and Energy Recharge needs */
export const samePlay = (a: RotationScore, b: RotationScore) =>
  a.time === b.time &&
  Math.abs(a.dps - b.dps) <= 1e-9 * Math.max(a.dps, b.dps) &&
  sameNeeds(a.er, b.er)

const sameNeeds = (a: RotationScore['er'], b: RotationScore['er']) => {
  const keys = Object.keys(a) as CharacterKey[]
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  )
}
