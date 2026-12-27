import { describe, expect, it } from 'vitest'
import { stateAt } from './stateAt'

describe('what a buff gives in a state', () => {
  const stacks = { 50: 'fifty', 100: 'hundred', 150: 'more' }

  it('is that state’s, and for a count between two the lower one’s', () => {
    expect(stateAt(stacks, '100')).toBe('hundred')
    expect(stateAt(stacks, '149')).toBe('hundred')
    expect(stateAt(stacks, '400')).toBe('more')
  })

  it('is the lowest one’s for a count below them all', () => {
    expect(stateAt(stacks, '7')).toBe('fifty')
  })

  it('is nothing for a state that is off or no count', () => {
    expect(stateAt(stacks, '')).toBeUndefined()
    expect(stateAt(stacks, 'full')).toBeUndefined()
    expect(stateAt({ '': 'always' }, '')).toBe('always')
    expect(stateAt({ on: 'on' }, '3')).toBeUndefined()
  })
})
