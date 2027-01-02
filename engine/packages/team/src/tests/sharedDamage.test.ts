import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { constant, constantFold } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { constValue } from '../objective'
import type { SharedRoll } from '../sharedDamage'
import { sharedPartNode, sharedParts } from '../sharedDamage'

const keys: CharacterKey[] = ['Zibai', 'Columbina', 'Zhongli', 'Pingmo']
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)
/** A hit of a shared reaction, by the game's rule: 60% of the highest, 30% of the second, 5% each */
const hitOf = (values: readonly number[]) =>
  sum(
    [...values]
      .sort((a, b) => b - a)
      .map((value, i) => value * ([0.6, 0.3][i] ?? 0.05))
  )
const sure = (...values: number[]): SharedRoll<number>[] =>
  values.map((value) => ({ base: value, crit: value * 2, chance: 0 }))

describe('sharedParts', () => {
  it('gives each contributor what its place adds', () => {
    const parts = sharedParts(sure(200, 1000, 100, 400))
    for (const [i, part] of [10, 600, 5, 120].entries())
      expect(parts[i]).toBeCloseTo(part, 9)
  })

  it('shares the places of contributors that tie', () => {
    const [first, second] = sharedParts(sure(1000, 1000.0000000001, 10))
    expect(first).toBeCloseTo(450, 6)
    expect(second).toBeCloseTo(450, 6)
    const [, low, also] = sharedParts(sure(1000, 100, 100))
    expect(low).toBeCloseTo(17.5, 9)
    expect(also).toBeCloseTo(17.5, 9)
  })

  it('gives one alone what the hit deals', () => {
    expect(sharedParts(sure(1000))[0]).toBeCloseTo(600, 9)
  })

  it('adds up to the hit, over who CRITs', () => {
    const rolls = [
      { base: 9237, crit: 33593, chance: 0.99 },
      { base: 11010, crit: 30653, chance: 0.4 },
      { base: 7600, crit: 21172, chance: 0.81 },
      { base: 7000, crit: 19362, chance: 0.66 },
    ]
    let hit = 0
    for (let mask = 0; mask < 16; mask++) {
      const crits = rolls.map((_, i) => !!(mask & (1 << i)))
      hit +=
        rolls.reduce(
          (p, { chance }, i) => p * (crits[i] ? chance : 1 - chance),
          1
        ) * hitOf(rolls.map(({ base, crit }, i) => (crits[i] ? crit : base)))
    }
    const parts = sharedParts(rolls)
    expect(sum(parts) / hit).toBeCloseTo(1, 12)
    for (let n = 1; n <= rolls.length; n++) {
      const some = rolls.slice(0, n)
      const nodes = some.map((roll, i) => ({
        characterKey: keys[i],
        base: constant(roll.base),
        crit: constant(roll.crit),
        chance: constant(roll.chance),
      }))
      sharedParts(some).forEach((part, i) => {
        const [node] = constantFold([sharedPartNode(nodes, keys[i])], {})
        expect(constValue(node) / part).toBeCloseTo(1, 12)
      })
    }
    expect(constValue(constantFold([sharedPartNode([], 'Zibai')], {})[0])).toBe(
      0
    )
  })
})
