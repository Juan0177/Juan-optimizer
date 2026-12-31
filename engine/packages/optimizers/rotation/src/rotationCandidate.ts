import type {
  RotationWait,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type { RotationPace } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationProfile } from './rotationProfile'

/** A rotation as a rotation search plays it, with the builds it searches for */
export interface RotationScore {
  dps: number
  /** Seconds per rotation */
  time: number
  /** Its first rotation and the ones after it, when it is counted from the fight's start */
  pace?: RotationPace
  /** The Energy Recharge each member needs for it (%), as the ER calculator works it out */
  er: Partial<Record<CharacterKey, number>>
  /** The parser's and the simulation's warnings */
  warnings: string[]
  /** Whose first Burst no Energy Recharge charges by its time, the fight starting with none */
  waiting?: CharacterKey[]
  /** What each rotation waits for to be ready, seconds */
  waits?: RotationWait[]
  /** What its player leaves out each time for being late (`neverPlayed`) */
  leftOut?: number[]
  /** …and what is played of the strings they never finish for it (`neverWhole`) */
  cut?: Record<number, string>
  /** How it spends its time and damage, member by member */
  profile?: RotationProfile
  /** It deals too little to matter (`RotationPlayOptions.least`): no Energy needs nor profile */
  low?: true
  /** What it is worth instead of its DPS, in DPS (`fightObjective`: how soon the fight is won) */
  objective?: number
}

/** How long a rotation is as it is shown: the ones after the first, seconds to 0.1 */
export const loopSeconds = ({
  time,
  pace,
}: Pick<RotationScore, 'time' | 'pace'>) =>
  Math.round((pace?.loop ?? time) * 10) / 10

/**
 * A rotation one change away, and the sort of change: those of one sort are worth about alike, and
 * the more so one member's at one place, so a search learns from the ones it has played which to
 * play next
 */
export interface RotationMove {
  steps: RotationWordStep[]
  sort: string
  /** Whose visit it changes, and after what */
  place?: string
  /** What that member's unmet Energy need costs, a share of the DPS: this may mend it */
  short?: number
}

export interface RotationCandidate extends RotationScore {
  text: string
  /**
   * About its DPS with builds that fund its Energy Recharge needs: the damage stats a lower need
   * frees or a higher one takes. Without prices for those, its DPS.
   */
  estimate: number
}

/** Whether two rotations play out the same, written differently: a dash that is waited out anyway */
export const samePlay = (
  a: Pick<RotationCandidate, 'time' | 'estimate'>,
  b: Pick<RotationCandidate, 'time' | 'estimate'>
) => a.time === b.time && Math.abs(a.estimate / b.estimate - 1) < 1e-9
