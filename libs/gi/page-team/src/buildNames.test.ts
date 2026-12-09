import { describe, expect, it } from 'vitest'
import { uniqueName } from './buildNames'

describe('a new build’s name', () => {
  it('is the name asked for while it is free, else the first free number after it', () => {
    expect(uniqueName([], 'New build')).toBe('New build')
    expect(uniqueName(['New build'], 'New build')).toBe('New build (2)')
    expect(
      uniqueName(['New build', 'New build (2)', 'New build (4)'], 'New build')
    ).toBe('New build (3)')
    expect(uniqueName(['Other'], 'New build')).toBe('New build')
  })
})
