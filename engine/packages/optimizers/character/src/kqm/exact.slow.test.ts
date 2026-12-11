import { describe, it } from 'vitest'
import {
  expectPackerMatchesLayouts,
  PACKER_SLOW_CASES,
} from '../tests/tierPackerOracle.js'

describe('createTierPacker Hall feasibility oracle vs exhaustive piece layouts (larger standards)', () => {
  it.each(
    PACKER_SLOW_CASES
  )('says a count fits exactly when some layout of game pieces holds it: $name', (c) =>
    expectPackerMatchesLayouts(c))
})
