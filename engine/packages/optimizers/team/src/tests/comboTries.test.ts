/** Which combination of changes is tried next, and what those tried say of the others */
import { describe, expect, it } from 'vitest'
import type { Guess } from '../comboTries'
import { createComboTries } from '../comboTries'
import { numbers } from './smallTeam'

const guess = (list: number[], worth: number, held = 0): Guess => ({
  list,
  worth,
  held,
})
const CHANCE = 0.3
const likeness = (a: readonly number[], b: readonly number[]) => {
  const both = a.filter((i) => b.includes(i)).length
  return both + (both * (both - 1)) / 2
}
/** What is likeliest of a list's error, given those of others: by solving for all of them at once */
const likeliestOff = (
  list: readonly number[],
  tried: readonly { list: readonly number[]; off: number }[]
) => {
  const rows = tried.map(({ list: a, off }, i) => [
    ...tried.map(({ list: b }, j) => likeness(a, b) + (i === j ? CHANCE : 0)),
    off,
  ])
  for (const [i, row] of rows.entries())
    for (const [k, other] of rows.entries()) {
      if (k === i) continue
      const times = other[i] / row[i]
      for (let j = i; j <= rows.length; j++) other[j] -= times * row[j]
    }
  return tried.reduce(
    (sum, { list: a }, i) =>
      sum + (likeness(list, a) * rows[i][rows.length]) / rows[i][i],
    0
  )
}

describe('the combination tried next', () => {
  it('is the likeliest, less what it is held back by', () => {
    const tries = createComboTries([
      guess([0], 104, 3),
      guess([1], 103),
      guess([0, 1], 102),
    ])
    expect(tries.likeliest()).toMatchObject({
      guess: { list: [1] },
      expected: 103,
    })
  })

  it('goes on with a change that promises more alone, when some with it led to less', () => {
    // (a weapon for a teammate's Energy, told right alone, and wrong with other changes)
    const tries = createComboTries([
      guess([0, 1, 2], 107.7),
      guess([1, 2, 3], 106.8),
      guess([1, 4], 103),
      guess([1], 104.5),
      guess([2], 104.3),
    ])
    const order: string[] = []
    for (let next = tries.likeliest(); next; next = tries.likeliest()) {
      if (next.expected < 100) break
      order.push(next.guess.list.join())
      tries.take(next.guess)(next.guess.list.length > 1 ? 95 : 103)
    }
    expect(order).toContain('1')
    expect(order).toContain('2')
  })

  it('learns from all tried what is likeliest of the others', () => {
    const next = numbers(7919)
    for (let round = 0; round < 20; round++) {
      const lists = new Map<string, Guess>()
      while (lists.size < 25) {
        const list = [0, 1, 2, 3, 4, 5, 6].filter(() => next() < 0.35)
        if (list.length) lists.set(list.join(), guess(list, 100 + 5 * next()))
      }
      const left = [...lists.values()]
      const tries = createComboTries(left)
      const tried: { list: readonly number[]; off: number }[] = []
      for (let i = 0; i < 8; i++) {
        const best = tries.likeliest()!
        for (const { list, worth } of left)
          expect(worth + likeliestOff(list, tried)).toBeLessThanOrEqual(
            best.expected + 1e-9
          )
        const { list, worth } = best.guess
        expect(best.expected).toBeCloseTo(worth + likeliestOff(list, tried), 9)
        const off = 10 * (next() - 0.7)
        tries.take(best.guess)(worth + off)
        tried.push({ list, off })
        left.splice(left.indexOf(best.guess), 1)
      }
    }
  })
})
