import { HOUR_MS, MINUTE_MS } from '@genshin-optimizer/common/util'
import { clock, resinAt, serverClock, withResin } from './clocks'

const noon = Date.UTC(2026, 11, 24, 12)

describe('serverClock', () => {
  it('shows the server’s hour and counts to its next 4:00', () => {
    const { time, untilReset } = serverClock(noon, 8 * HOUR_MS)
    expect(time.toISOString()).toBe('2026-12-24T20:00:00.000Z')
    expect(untilReset).toBe(8 * HOUR_MS)
  })
  it('counts to the same day’s 4:00 before it', () => {
    const { untilReset } = serverClock(noon, -9.5 * HOUR_MS)
    expect(untilReset).toBe(1.5 * HOUR_MS)
  })
  it('begins a new day at 4:00', () => {
    expect(serverClock(noon, -8 * HOUR_MS).untilReset).toBe(24 * HOUR_MS)
  })
})

describe('resin', () => {
  const stored = { resin: 100, resinDate: noon }
  it('gains one every 8 minutes, up to 200', () => {
    expect(resinAt(stored, noon + 20 * MINUTE_MS)).toMatchObject({
      resin: 102,
      full: false,
      nextAt: noon + 24 * MINUTE_MS,
      fullAt: noon + 800 * MINUTE_MS,
    })
    expect(resinAt(stored, noon + 900 * MINUTE_MS)).toEqual({
      resin: 200,
      full: true,
      fullAt: noon + 800 * MINUTE_MS,
    })
  })
  it('keeps what is held above 200', () => {
    expect(
      resinAt({ resin: 260, resinDate: noon }, noon + HOUR_MS)
    ).toMatchObject({ resin: 260, full: true })
  })
  it('keeps the time run towards the next one when some is spent', () => {
    const now = noon + 20 * MINUTE_MS
    expect(withResin(stored, 62, now, { spent: true })).toEqual({
      resin: 62,
      resinDate: noon + 16 * MINUTE_MS,
    })
    expect(withResin(stored, 62, now)).toEqual({ resin: 62, resinDate: now })
  })
  it('starts counting when a full one is spent', () => {
    const now = noon + 900 * MINUTE_MS
    expect(withResin(stored, 180, now, { spent: true })).toEqual({
      resin: 180,
      resinDate: now,
    })
  })
})

it('writes a time without the hours it has not', () => {
  expect(clock(3 * HOUR_MS + 5 * MINUTE_MS + 9999)).toBe('3:05:09')
  expect(clock(4 * MINUTE_MS + 5000)).toBe('4:05')
  expect(clock(-5)).toBe('0:00')
})
