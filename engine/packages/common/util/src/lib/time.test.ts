import { fileTime } from './time'

describe('fileTime', () => {
  it('is the local time, whatever the date in UTC', () => {
    expect(fileTime(new Date(2026, 11, 28, 0, 5, 9))).toBe(
      '2026-12-28_00-05-09'
    )
    expect(fileTime(new Date(2026, 6, 1, 23, 59, 59))).toBe(
      '2026-07-01_23-59-59'
    )
  })
})
