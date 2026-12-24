import { describe, expect, it } from 'vitest'
import { MEASURED, SEARCH_BUDGET_SECONDS, searchSizes } from './searchSizes'

describe('how many teams a search tries', () => {
  it.each([
    { estimate: 3, full: 15, candidates: 40, finalists: 10, seconds: 270 },
    { estimate: 5, full: 40, candidates: 32, finalists: 5, seconds: 360 },
    // (fewer estimates than their half holds: five full runs come first)
    { estimate: 15, full: 45, candidates: 9, finalists: 5, seconds: 360 },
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
      finalists: 5,
    })
  })

  it('counts the time spent and the runs made', () => {
    const run = { estimate: 5, full: 40 }
    // (100 s gone, 60 left before the time of five full runs: 12 more)
    expect(
      searchSizes(run, {
        elapsed: 100,
        candidates: 12,
        fulls: 0,
        inFull: 0,
      })
    ).toEqual({
      candidates: 24,
      finalists: 5,
    })
  })

  it('keeps the time of the full runs not made yet, the made one out of the estimates’ share', () => {
    const run = { estimate: 10, full: 50 }
    // (60 s of estimates and one full run: 50 s before the time of the other four)
    expect(
      searchSizes(run, { elapsed: 110, candidates: 6, fulls: 1, inFull: 50 })
        .candidates
    ).toBe(11)
    // (each full run 20 s: 120 s of the estimates' own 180 left)
    expect(
      searchSizes(
        { estimate: 10, full: 20 },
        { elapsed: 80, candidates: 6, fulls: 1, inFull: 20 }
      ).candidates
    ).toBe(18)
  })

  it('at the measured times, all the candidates and more than five finalists', () => {
    const { candidates, finalists } = searchSizes(MEASURED)
    expect(candidates).toBe(40)
    expect(finalists).toBe(10)
  })
})
