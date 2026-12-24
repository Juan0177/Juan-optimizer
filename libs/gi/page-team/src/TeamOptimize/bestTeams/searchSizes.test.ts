import { describe, expect, it } from 'vitest'
import { MEASURED, SEARCH_BUDGET_SECONDS, searchSizes } from './searchSizes'

describe('how many teams a search tries', () => {
  it.each([
    { estimate: 3, full: 15, candidates: 40, finalists: 10, seconds: 270 },
    { estimate: 5, full: 40, candidates: 30, finalists: 3, seconds: 270 },
  ])('fits both stages in the budget: $estimate s and $full s a run', ({
    estimate,
    full,
    candidates,
    finalists,
    seconds,
  }) => {
    expect(searchSizes(estimate, full)).toEqual({ candidates, finalists })
    expect(candidates * estimate + finalists * full).toBe(seconds)
    expect(seconds).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('keeps the least of each stage on a slow machine, past the budget', () => {
    expect(searchSizes(20, 70)).toEqual({ candidates: 12, finalists: 3 })
  })

  it('the measured sizes keep at least three finalists inside the budget when the machine allows', () => {
    const { candidates, finalists } = searchSizes(
      MEASURED.estimate,
      MEASURED.full
    )
    expect(finalists).toBeGreaterThanOrEqual(3)
    expect(candidates).toBeGreaterThanOrEqual(12)
  })
})
