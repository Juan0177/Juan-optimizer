import { describe, it } from 'vitest'
import { expectSeedMatchesBruteForce } from '../tests/customRollsOracle.js'

describe('Custom set wanted rolls (the seeds whose brute force takes seconds)', () => {
  it.each(
    Array.from({ length: 34 }, (_, i) => 16 + i)
  )('finds the best layout that holds them, as every layout there is says: seed %i', (c) =>
    expectSeedMatchesBruteForce(c))
})
