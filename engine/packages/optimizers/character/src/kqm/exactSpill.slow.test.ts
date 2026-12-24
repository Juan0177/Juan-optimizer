import { describe, expect, it } from 'vitest'
import { bruteForce, MAIN_VALUES } from '../tests/customRollsOracle.js'
import { limitsOf, spillCase } from '../tests/spillCases.js'
import { betterScore, UNMADE } from './problem.js'
import { placeRolls } from './rolls.js'

describe('random rolls on stats the build reads', () => {
  it.each(
    [2, 4, 6, 10, 7, 11, 13, 17, 19].map((seed) => ({
      seed,
      limited: seed % 2 === 1,
    }))
  )('no layout there is beats the ceiling that rules main stats out: $seed, limits $limited', ({
    seed,
    limited,
  }) => {
    const { against, label, mains, problem, sets, standard } = spillCase(
      seed,
      (r) => ({ rolls: 10, ...(limited && { limits: limitsOf(r) }) })
    )
    const best = bruteForce(problem, sets, mains, standard)
    const exact = placeRolls(problem, sets, mains, MAIN_VALUES, true, true)
    expect(betterScore(exact.score, best), label).toBe(false)
    if (best === UNMADE) return
    const { deficit, total } = best
    expect(against({ total: total * (1 - 1e-9), deficit }), label).toBeDefined()
  })
})
