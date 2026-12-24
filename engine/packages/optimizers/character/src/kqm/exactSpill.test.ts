/** Random rolls that land on stats a build reads: the exact search's ceiling over them */
import { describe, expect, it } from 'vitest'
import { MAIN_VALUES } from '../tests/customRollsOracle.js'
import { limitsOf, spillCase } from '../tests/spillCases.js'
import { UNMADE } from './problem.js'
import { placeRolls } from './rolls.js'

describe('random rolls on stats the build reads', () => {
  /** (tight enough to be worth asking: a build `far` times better needs no search) */
  const expectCeilings = (
    seeds: number,
    standardOf: Parameters<typeof spillCase>[1],
    far: (standard: ReturnType<typeof standardOf>) => number
  ) => {
    let made = 0
    for (let seed = 0; seed < seeds; seed++) {
      const one = spillCase(seed, standardOf)
      const { against, label, mains, problem, sets, standard } = one
      const { score } = placeRolls(problem, sets, mains, MAIN_VALUES)
      // (no layout keeps within some limits)
      if (score === UNMADE) continue
      made++
      const { deficit, total } = score
      const beaten = against({ total: total * (1 - 1e-9), deficit })
      expect(beaten, label).toBeDefined()
      const better = { total: total * far(standard), deficit }
      expect(against(better), label).toBeUndefined()
    }
    return made
  }

  it('never lift a layout over the ceiling that rules main stats out', () => {
    const made = expectCeilings(
      120,
      (r) =>
        r() < 0.4
          ? 'casual'
          : {
              rolls: 10 + Math.floor(r() * 5),
              ...(r() < 0.3 && { liners: 3 }),
              ...(r() < 0.2 && { highest: true }),
            },
      (standard) => (standard === 'casual' ? 1.05 : 1.12)
    )
    expect(made).toBe(120)
  }, 60_000)

  it('…nor with Custom’s limits on some stats', () => {
    const made = expectCeilings(
      120,
      (r) => ({
        rolls: 10 + Math.floor(r() * 5),
        ...(r() < 0.3 && { liners: 3 }),
        limits: limitsOf(r),
      }),
      () => 1.2
    )
    expect(made).toBeGreaterThan(80)
  }, 60_000)
})
