import { describe, expect, it } from 'vitest'
import { createSearchClock } from './searchClock'
import { FULL_OVER_ESTIMATE, MEASURED } from './searchSizes'

/** Whether another full run starts at `at` seconds, after full runs of these */
function fits(runs: number[], at: number) {
  let ms = 0
  const clock = createSearchClock(() => ms)
  for (const seconds of runs) {
    const taken = clock.run('full')
    ms += seconds * 1000
    taken()
  }
  ms = at * 1000
  return clock.fits()
}

describe('another full run after the top 5', () => {
  it('starts when one of the usual time ends in time, though the longest would not', () => {
    expect(fits([70, 29, 52], 295)).toBe(true)
    // (the median: 52)
    expect(fits([70, 29, 52], 308)).toBe(true)
    expect(fits([70, 29, 52], 309)).toBe(false)
  })

  it('does not start when one as long as the longest would pass 390 s', () => {
    expect(fits([90, 20, 30], 300)).toBe(true)
    expect(fits([90, 20, 30], 301)).toBe(false)
  })

  it('looks back on the last three alone', () => {
    expect(fits([200, 20, 20, 20], 340)).toBe(true)
    expect(fits([20, 20, 20, 90, 90], 265)).toBe(true)
    expect(fits([20, 20, 20, 90, 90], 271)).toBe(false)
  })
})

describe('what a search with its own plan reads', () => {
  it('a budget of its own: a 10 s full run fits at 465 s of 480, not at 475 s', () => {
    let ms = 0
    const clock = createSearchClock(() => ms, { seconds: 480, overrun: 520 })
    const taken = clock.run('full')
    ms = 10_000
    taken()
    ms = 465_000
    expect(clock.elapsed()).toBe(465)
    expect(clock.fits()).toBe(true)
    ms = 475_000
    expect(clock.fits()).toBe(false)
  })

  it('expected: the reference machine’s until a run is timed', () => {
    let ms = 0
    const clock = createSearchClock(() => ms)
    expect(clock.expected('estimate')).toBe(MEASURED.estimate)
    expect(clock.expected('full')).toBe(FULL_OVER_ESTIMATE * MEASURED.estimate)
    const taken = clock.run('estimate')
    ms = 4000
    taken()
    expect(clock.expected('estimate')).toBe(4)
    expect(clock.expected('full')).toBe(FULL_OVER_ESTIMATE * 4)
  })
})
