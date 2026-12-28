import { describe, expect, it } from 'vitest'
import { createReplayOrder } from '../nearTeams'
import type { PlayLean } from '../playLeans'

const leans = [{}, {}] as PlayLean[]

describe('the order near-equal teams are replayed in', () => {
  it('is by what they are told while nothing was replayed', () => {
    const { hopeOf } = createReplayOrder(leans)
    const place = { amounts: [0.5, 0.5] }
    expect(hopeOf(place, 120)).toBeGreaterThan(hopeOf(place, 119))
  })

  it('counts what the replays near a team did over what they were told', () => {
    const { hopeOf, learn } = createReplayOrder(leans)
    learn({ amounts: [0.2, 0.2] }, 0.02)
    learn({ amounts: [0.8, 0.8] }, -0.02)
    const near = hopeOf({ amounts: [0.22, 0.2] }, 100)
    const far = hopeOf({ amounts: [0.8, 0.78] }, 100)
    expect(near).toBeCloseTo(Math.log(100) + 0.02, 2)
    expect(far).toBeCloseTo(Math.log(100) - 0.02, 2)
    // (one it knows exactly)
    expect(hopeOf({ amounts: [0.8, 0.8] }, 100)).toBeCloseTo(
      Math.log(100) - 0.02,
      6
    )
  })

  it('tells teams with other weapons less by each other', () => {
    const { hopeOf, learn } = createReplayOrder(leans)
    learn({ amounts: [0.5, 0.5], kinds: [1, 2, 3] }, -0.03)
    learn({ amounts: [0.5, 0.5], kinds: [1, 2, 4] }, 0.03)
    const at = (kinds: number[]) => hopeOf({ amounts: [0.5, 0.5], kinds }, 100)
    expect(at([1, 2, 3])).toBeLessThan(at([1, 2, 4]))
    expect(at([1, 2, 4])).toBeCloseTo(Math.log(100) + 0.03, 6)
  })

  it('hopes for less of it where a play is the average of many with random hits', () => {
    const [one, many] = [1, 32].map((samples) => {
      const order = createReplayOrder(leans, samples)
      order.learn({ amounts: [0.1, 0.1] }, 0)
      return order.hopeOf({ amounts: [0.9, 0.9] }, 100)
    })
    expect(many).toBeLessThan(one)
    expect(many).toBeGreaterThan(Math.log(100))
  })

  it('hopes for more of a team that is far from every replay', () => {
    const { hopeOf, learn } = createReplayOrder(leans)
    learn({ amounts: [0.1, 0.1] }, 0)
    expect(hopeOf({ amounts: [0.9, 0.9] }, 100)).toBeGreaterThan(
      hopeOf({ amounts: [0.1, 0.1] }, 100)
    )
  })
})
