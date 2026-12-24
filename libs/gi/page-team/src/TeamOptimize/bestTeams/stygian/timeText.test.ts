// juanlab: three teams for Stygian Onslaught, tests of a boss's time in words
import { describe, expect, it } from 'vitest'
import { overBy, timeText, totalText } from './timeText'

describe('timeText', () => {
  it.each([
    [92, '1:32'],
    [135, '2:15'],
    [5, '0:05'],
    [0, '0:00'],
    [119.6, '2:00'],
    [120, '2:00'],
    [599.7, '10:00'],
  ])('%s s: %s', (seconds, text) => {
    expect(timeText(seconds)).toBe(text)
  })

  it.each([
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
  ])('unknown (%s): a dash', (seconds) => {
    expect(timeText(seconds)).toBe('—')
  })

  it('just over the limit never reads as the limit', () => {
    expect(timeText(120.2)).toBe('2:01')
    expect(overBy(120.2)).toBe(1)
  })
})

describe('overBy', () => {
  it.each([
    [92, 0],
    [120, 0],
    [120.6, 1],
    [135, 15],
    [135.4, 15],
    [Number.NaN, 0],
  ])('%s s: %s', (seconds, over) => {
    expect(overBy(seconds)).toBe(over)
  })
})

describe('totalText', () => {
  it.each([
    [[92, 108, 135], '5:35'],
    // (2:01 each: only a boss's own time has a limit to be told from)
    [[120.1, 120.1, 120.1], '6:03'],
    [[120.2], '2:01'],
    [[60.4, 60.4], '2:00'],
  ])('the sum of the times as they are shown, %s: %s', (seconds, text) => {
    expect(totalText(seconds)).toBe(text)
  })

  it.each([
    [[92, undefined]],
    [[92, Number.NaN]],
    [[]],
  ])('one unknown, or none at all (%s): a dash', (seconds) => {
    expect(totalText(seconds)).toBe('—')
  })
})
