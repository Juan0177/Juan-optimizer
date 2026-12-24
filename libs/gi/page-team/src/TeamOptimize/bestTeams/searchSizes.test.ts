import { describe, expect, it } from 'vitest'
import { MEASURED, SEARCH_BUDGET_SECONDS, searchSizes } from './searchSizes'

describe('how many teams a search tries', () => {
  it.each([
    { estimate: 3, full: 15, candidates: 40, finalists: 10, seconds: 270 },
    { estimate: 5, full: 40, candidates: 30, finalists: 3, seconds: 270 },
    // (fewer estimates than their half holds: three full runs come first)
    { estimate: 15, full: 60, candidates: 8, finalists: 3, seconds: 300 },
  ])('fits both stages in the budget: $estimate s and $full s a run', ({
    estimate,
    full,
    candidates,
    finalists,
    seconds,
  }) => {
    expect(searchSizes({ estimate, full })).toEqual({ candidates, finalists })
    expect(candidates * estimate + finalists * full).toBe(seconds)
    expect(seconds).toBeLessThanOrEqual(SEARCH_BUDGET_SECONDS)
  })

  it('keeps the least of each stage on a slow machine, past the budget', () => {
    expect(searchSizes({ estimate: 20, full: 70 })).toEqual({
      candidates: 6,
      finalists: 3,
    })
  })

  it('counts the time spent and the runs made', () => {
    const run = { estimate: 5, full: 40 }
    // (100 s gone, 50 left of the estimates' half: 10 more)
    expect(
      searchSizes(run, {
        elapsed: 100,
        candidates: 12,
        fulls: 0,
        inFull: 0,
      })
    ).toEqual({
      candidates: 22,
      finalists: 3,
    })
  })

  it('keeps the time of the full runs not made yet, the made one out of the estimates’ share', () => {
    const run = { estimate: 10, full: 70 }
    // (60 s of estimates and one full run: 30 s before the time of the other two)
    expect(
      searchSizes(run, { elapsed: 130, candidates: 6, fulls: 1, inFull: 70 })
        .candidates
    ).toBe(9)
    // (each full run 20 s: 90 s of the estimates' own 150 left)
    expect(
      searchSizes(
        { estimate: 10, full: 20 },
        { elapsed: 80, candidates: 6, fulls: 1, inFull: 20 }
      ).candidates
    ).toBe(15)
  })

  it('at the measured times, all the candidates and more than three finalists', () => {
    const { candidates, finalists } = searchSizes(MEASURED)
    expect(candidates).toBe(40)
    expect(finalists).toBe(10)
  })
})
