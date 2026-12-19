import { describe, expect, it } from 'vitest'
import { levelsFor } from './TeamSensitivity'

describe('the levels What raises team damage offers', () => {
  it('offers level 90 while a member is below it', () => {
    expect(levelsFor(false, [80, 90, 90, 90])).toEqual([80, 90, 95, 100])
    expect(levelsFor(false, [70, 80, 80, 80])).toEqual([80, 90, 95, 100])
  })

  it('leaves it out when every member is at level 90 or above', () => {
    expect(levelsFor(false, [90, 90, 90, 90])).toEqual([80, 95, 100])
    expect(levelsFor(false, [90, 95, 100, 90])).toEqual([80, 95, 100])
  })

  it('offers KQM only the levels above its builds’ 90', () => {
    expect(levelsFor(true, [80, 80, 80, 80])).toEqual([95, 100])
  })
})
