import { describe, expect, it } from 'vitest'
import { timeAgo } from './timeAgo'

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = Date.UTC(2026, 11, 24, 12)
const ago = (seconds: number, language?: string) =>
  timeAgo(now - seconds * 1000, language, now)

describe('timeAgo', () => {
  it.each([
    [0, 'now'],
    [59, 'now'],
    [MINUTE, '1 minute ago'],
    [2 * HOUR + 40 * MINUTE, '2 hours ago'],
    [DAY, 'yesterday'],
    [6 * DAY, '6 days ago'],
    [7 * DAY, 'last week'],
    [30 * DAY, 'last month'],
    [800 * DAY, '2 years ago'],
  ])('%i seconds: %s', (seconds, text) => {
    expect(ago(seconds)).toBe(text)
  })

  it('takes a time still to come (another device’s clock) for now', () => {
    expect(ago(-5 * HOUR)).toBe('now')
  })

  it('speaks the reader’s language, by the app’s own names too', () => {
    expect(ago(2 * HOUR, 'de')).toBe('vor 2 Stunden')
    expect(ago(2 * HOUR, 'chs')).toBe('2小时前')
    expect(ago(2 * HOUR, 'cht')).toBe('2 小時前')
  })
})
