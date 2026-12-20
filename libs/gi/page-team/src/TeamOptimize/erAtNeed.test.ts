import { describe, expect, it } from 'vitest'
import { erAtNeed } from './useEnergyTimeline'

describe("Team optimize writer's Energy: the ER the run gives each member", () => {
  it('raises a member short of what the calculator needs to that need', () => {
    expect(
      erAtNeed(
        { Anastasya: 1.279, Danica: 1.564, Mitya: 1.097 },
        { Anastasya: 139.8, Danica: 208.1 },
        new Set()
      )
    ).toEqual({
      Anastasya: expect.closeTo(1.398, 9),
      Danica: expect.closeTo(2.081, 9),
      Mitya: 1.097,
    })
  })

  it('keeps a build above its need as it is', () => {
    expect(erAtNeed({ Odette: 1.6 }, { Odette: 120 }, new Set())).toEqual({
      Odette: 1.6,
    })
  })

  it('leaves kept and TC members on their own builds', () => {
    expect(
      erAtNeed(
        { Anastasya: 1.279, Danica: 1.564 },
        { Anastasya: 139.8, Danica: 208.1 },
        new Set(['Danica'] as const)
      )
    ).toEqual({ Anastasya: expect.closeTo(1.398, 9), Danica: 1.564 })
  })
})
