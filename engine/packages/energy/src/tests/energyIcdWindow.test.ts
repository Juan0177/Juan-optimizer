import { describe, expect, it } from 'vitest'
import { KIT_ENERGY } from '../kitEnergy'

describe('an Energy gain on an internal cooldown', () => {
  it('counts the cooldown from a gain before the window (Danica’s C1 Entry, 14 s)', () => {
    const sim = {
      start: 900,
      frames: 1000,
      hits: [],
      actions: [
        { characterKey: 'Danica', start: 800, text: 'Entry' },
        { characterKey: 'Danica', start: 1200, text: 'Entry' },
        { characterKey: 'Danica', start: 1700, text: 'Entry' },
      ],
    }
    const gains: number[] = []
    const energy = KIT_ENERGY.Danica!(
      'Danica',
      sim as never,
      ['Danica', 'Odette'],
      1,
      { Danica: 1 },
      (frame) => gains.push(frame)
    )
    // (800's gain holds the cooldown until 1640: 1200 gives none, 1700 does)
    expect(gains).toEqual([1700])
    expect(energy.Danica).toBe(20)
  })
})
