import { describe, it } from 'vitest'
import { expectOnePlayMatchesTwo, SLOW_PLAY_CASES } from './writtenPlayCompare'

describe('a written rotation played once for its damage and its energy (every other template)', () => {
  it.each(
    SLOW_PLAY_CASES
  )('plays and counts as two plays did: %s (%s)', (_, how, template) =>
    expectOnePlayMatchesTwo(how, template))
})
