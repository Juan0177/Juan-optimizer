import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import { wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { RotationScore } from './rotationCandidate'
import type { ClimbPlay } from './rotationClimb'
import { CHECKED_OFFSETS } from './rotationClimb'
import type { ClimbRules } from './rotationClimbRules'
import type { PlayedRotation } from './rotationClimbNodes'
import { loopKey, setupFirst } from './rotationLoop'

/** Written from its setup, a rotation is the same one if it is worth this share of it at least */
const SAME = 0.997

interface Written {
  text: string
  steps: RotationWordStep[]
  plays: { score: RotationScore; value: number }[]
}

/** The best rotations of a search, played as they are written from their setup too */
export class SetupFirst {
  private readonly rules: Pick<ClimbRules, 'main' | 'value'>
  /** By their loop (`loopKey`); undefined: it is written so already */
  private readonly written = new Map<string, Written | undefined>()

  constructor(rules: Pick<ClimbRules, 'main' | 'value'>) {
    this.rules = rules
  }

  /** What to play of them, at every swap time */
  plays(rotations: readonly PlayedRotation[]): ClimbPlay[] {
    return rotations.flatMap((rotation) => {
      const loop = loopKey(rotation.steps)
      if (this.written.has(loop)) return []
      const steps = setupFirst(rotation.steps, this.rules.main)
      const text = wordsRotationText(steps)
      const already = text === rotation.text
      this.written.set(loop, already ? undefined : { text, steps, plays: [] })
      return already
        ? []
        : CHECKED_OFFSETS.map((swapOffset) => ({
            text,
            swapOffset,
            check: true as const,
          }))
    })
  }

  add({ text }: ClimbPlay, score: RotationScore | undefined) {
    for (const own of this.written.values()) {
      if (own?.text !== text || !score || score.dps <= 0) continue
      const value = this.rules.value(score, own.steps, true)
      if (value !== undefined) own.plays.push({ score, value })
    }
  }

  /** A rotation as it is written from its setup, if it plays the same */
  of(rotation: PlayedRotation): PlayedRotation {
    const own = this.written.get(loopKey(rotation.steps))
    if (!own || own.plays.length < CHECKED_OFFSETS.length) return rotation
    const { text, steps, plays } = own
    const value =
      plays.reduce((sum, play) => sum + play.value, 0) / plays.length
    if (value < rotation.value * SAME) return rotation
    const [{ score }] = [...plays].sort(
      (a, b) => Math.abs(a.value - value) - Math.abs(b.value - value)
    )
    return { text, steps, value, checked: true, score }
  }
}
