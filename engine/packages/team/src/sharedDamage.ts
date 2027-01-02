import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  max,
  min,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'

/** A shared reaction's hit: this much of every contributor's damage, and more of the two highest */
export const SHARED_EACH = 0.05
export const SHARED_HIGHEST = 0.55
export const SHARED_SECOND = 0.25

/** A contributor's own damage of a shared reaction without and with a CRIT, and its CRIT chance */
export interface SharedRoll<T> {
  base: T
  crit: T
  chance: T
}
export interface SharedContribution extends SharedRoll<OptNode> {
  characterKey: CharacterKey
}

/** Contributors with the same stats differ by rounding alone */
const TIE = 1 + 1e-9

/** 1: `value` is over `other`, 0.5: they tie (and share their places' weights), 0: it is under */
const isOver = (value: number, other: number) =>
  (Number(value * TIE >= other) + Number(value >= other * TIE)) / 2
const isOverNode = (value: OptNode, other: OptNode) =>
  prod(
    0.5,
    sum(
      threshold(prod(value, TIE), other, 1, 0),
      threshold(value, prod(other, TIE), 1, 0)
    )
  )

/** What each contributor adds to a shared reaction's hit, on average over who of them CRITs */
export function sharedParts(rolls: readonly SharedRoll<number>[]): number[] {
  const parts = rolls.map(() => 0)
  for (let mask = 0; mask < 1 << rolls.length; mask++) {
    let chance = 1
    const values = rolls.map((roll, i) => {
      const crits = !!(mask & (1 << i))
      chance *= crits ? roll.chance : 1 - roll.chance
      return crits ? roll.crit : roll.base
    })
    if (!chance) continue
    values.forEach((value, i) => {
      const [first, second] = values
        .filter((_, j) => j !== i)
        .sort((a, b) => b - a)
      const weight =
        SHARED_EACH +
        SHARED_SECOND * (second === undefined ? 1 : isOver(value, second)) +
        (SHARED_HIGHEST - SHARED_SECOND) *
          (first === undefined ? 1 : isOver(value, first))
      parts[i] += chance * weight * value
    })
  }
  return parts
}

/** `sharedParts` of one contributor as a formula */
export function sharedPartNode(
  contributions: readonly SharedContribution[],
  characterKey: CharacterKey
): OptNode {
  const own = contributions.find((c) => c.characterKey === characterKey)
  if (!own) return constant(0)
  const others = contributions.filter((c) => c !== own)
  const rolled = (
    { base, crit, chance }: SharedContribution,
    crits: boolean
  ) =>
    crits
      ? { value: crit, chance }
      : { value: base, chance: sum(1, prod(-1, chance)) }
  return sum(
    ...[false, true].flatMap((crits) => {
      const { value, chance } = rolled(own, crits)
      return Array.from({ length: 1 << others.length }, (_, mask) => {
        const rolls = others.map((c, i) => rolled(c, !!(mask & (1 << i))))
        const values = rolls.map((r) => r.value)
        const pairs = values.flatMap((a, i) =>
          values.slice(i + 1).map((b) => min(a, b))
        )
        const weight = sum(
          SHARED_EACH,
          prod(
            SHARED_SECOND,
            pairs.length ? isOverNode(value, max(...pairs)) : 1
          ),
          prod(
            SHARED_HIGHEST - SHARED_SECOND,
            values.length ? isOverNode(value, max(...values)) : 1
          )
        )
        return prod(chance, ...rolls.map((r) => r.chance), weight, value)
      })
    })
  )
}
