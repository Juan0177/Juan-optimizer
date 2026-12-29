import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { RotationMove, RotationScore } from './rotationCandidate'

/* The rotations a climb knows, their changes, and what they gain over one another */

export interface Move extends RotationMove {
  text: string
  /** The share of DPS it gains: played here (`known`), or as it did elsewhere */
  gain?: number
  known: boolean
  /** How far off that may be */
  spread?: number
  /**
   * Why more is known of it than its sort: it did `gain` elsewhere or with other builds, it is a
   * few known ones, or it makes a loop played before from another visit (`loopKey`)
   */
  how?: 'carried' | 'before' | 'together' | 'twin'
}

/** A start and what came of it */
export interface Line {
  best?: Node
  /** Rotations that may be better, not checked yet */
  found: Node[]
  /**
   * The best of each plan (`rotationPlan`, and what the main DPS mostly plays), and the plays
   * spent looking into it
   */
  plans: Map<string, Node>
  looked: Map<string, number>
  plays: number
  turn: number
}

/** A line nothing was played for yet */
export const newLine = (): Line => ({
  found: [],
  plans: new Map(),
  looked: new Map(),
  plays: 0,
  turn: 0,
})

export interface PlayedRotation {
  text: string
  steps: readonly RotationWordStep[]
  /**
   * What it is worth: the average over its swap times once `checked`; till then read from its
   * plays against those of the rotation it comes from
   */
  value: number
  checked: boolean
  /** Its play at the swap time closest to that average */
  score: RotationScore
}

export interface Node extends PlayedRotation {
  plan: string
  /** `ClimbRules.shapes` */
  shape: number
  line: Line
  from?: Node
  /** The change of `from` it is */
  move?: Move
  kept: boolean
  /** None of its changes promises anything */
  spent?: true
  values: Map<number, number>
  scores: Map<number, RotationScore>
  /** The swap time its changes are played at */
  offset: number
  /** Checks asked for and not back yet */
  asked: number[]
  /** Changes of it given out */
  tries: number
  moves?: Move[]
}

/** A rotation that can't be kept, as a gain */
export const LOST = -0.5

export const average = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** What a rotation not checked yet is worth: read from its plays against those it comes from */
export function worthOf({ values, from }: Node): number {
  const shares = [...values].flatMap(([offset, value]) => {
    const was = from?.values.get(offset)
    return was ? [value / was] : []
  })
  return from && shares.length
    ? from.value * average(shares)
    : average([...values.values()])
}

/** The share a rotation gains over another: over their swap times once both are checked */
export function gainOver(node: Node, from: Node): number {
  if (!node.kept) return LOST
  const own = node.values.get(from.offset)
  const was = from.values.get(from.offset)
  return node.checked && from.checked
    ? node.value / from.value - 1
    : own && was
      ? own / was - 1
      : node.value / from.value - 1
}
