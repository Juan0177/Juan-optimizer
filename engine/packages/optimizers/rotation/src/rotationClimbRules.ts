import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMove, RotationScore } from './rotationCandidate'

/** A rotation to climb from, or a few it goes on from the best of: ways to end the same turn */
export type ClimbStart = readonly (readonly RotationWordStep[])[]

/** How a climb judges and changes rotations */
export interface ClimbRules {
  members: readonly RotationMember[]
  main: CharacterKey
  /** The rotations one change away from a played one */
  moves: (
    steps: readonly RotationWordStep[],
    score: RotationScore
  ) => RotationMove[]
  /** Whether a rotation keeps to what the search may write */
  allowed: (steps: readonly RotationWordStep[]) => boolean
  /**
   * What a play is worth, in DPS; undefined: the rotation is not to be kept. `check`: only another
   * swap time of one that is
   */
  value: (
    score: RotationScore,
    steps: readonly RotationWordStep[],
    check: boolean
  ) => number | undefined
  /** What a rotation's unmet Energy needs cost it, a share of the DPS */
  short?: (score: RotationScore) => number
  /** The DPS a change of a rotation worth `value` is of no use below, whatever Energy it needs */
  least?: (value: number) => number
  /**
   * What shape a rotation has, and the same one in others: a few changes seldom lead from one to
   * another, so each has turns of its own. None: all have the same. `score`: its play, once it has one
   */
  shapes?: {
    of: (steps: readonly RotationWordStep[]) => number
    others: (
      steps: readonly RotationWordStep[],
      score?: RotationScore
    ) => RotationWordStep[][]
  }
  /** Once nothing promises anything any more it tries whatever is left, instead of ending */
  exhaustive?: boolean
}
