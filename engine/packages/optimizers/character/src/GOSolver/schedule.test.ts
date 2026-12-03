import { describe, expect, it } from 'vitest'
import { insertTop } from './schedule.js'

describe('the top builds', () => {
  it('keep out a NaN value, which would stand last for good', () => {
    const top = [{ value: 10, artifactIds: ['a'] }]
    expect(insertTop(top, { value: Number.NaN, artifactIds: ['b'] }, 2)).toBe(
      false
    )
    expect(insertTop(top, { value: 5, artifactIds: ['c'] }, 2)).toBe(true)
    expect(insertTop(top, { value: 8, artifactIds: ['d'] }, 2)).toBe(true)
    expect(top.map((b) => b.value)).toEqual([10, 8])
  })
})
