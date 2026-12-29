import { describe, expect, it } from 'vitest'
import type { Node } from '../rotationClimbNodes'
import { newLine } from '../rotationClimbNodes'
import { linesInTurn } from '../rotationClimbTurns'

/** A start whose best is worth `value`, with so many visits of the main DPS in `time` seconds */
const start = (shape: number, value: number, time = 20) => ({
  value,
  line: { ...newLine(), best: { shape, value, score: { time } } as Node },
})

/** How often each start is climbed from in 1,000 turns, a share */
function shares(starts: ReturnType<typeof start>[]) {
  const ranked = [...starts].sort((a, b) => b.value - a.value)
  const spent = new Map<number, number>()
  for (let played = 0; played < 1000; played++) {
    const [line] = linesInTurn(ranked, { played, risen: played, spent })
    const { shape } = line.best!
    line.plays++
    spent.set(shape, (spent.get(shape) ?? 0) + 1)
  }
  return starts.map(({ line }) => line.plays / 1000)
}

describe('whose turn it is to be climbed from', () => {
  it('every shape’s, more often that of a better one', () => {
    const [best, near, far] = shares([
      start(1, 100),
      start(2, 97),
      start(3, 80),
    ])
    expect(best).toBeGreaterThan(0.55)
    expect(near).toBeGreaterThan(0.15)
    expect(far).toBe(0)
  })

  it('seldom that of a loop twice as long, unless it is better', () => {
    const [short, long] = shares([start(1, 100), start(2, 100, 40)])
    expect(long).toBeLessThan(0.15)
    expect(short + long).toBeCloseTo(1)
    expect(shares([start(1, 100), start(2, 106, 40)])[1]).toBeGreaterThan(0.6)
  })

  it('within a shape, that of the better starts', () => {
    const [first, second, last] = shares([
      start(1, 100),
      start(1, 99),
      start(1, 60),
    ])
    expect(first).toBeGreaterThan(0.4)
    expect(second).toBeGreaterThan(0.2)
    expect(last).toBeLessThan(0.1)
  })
})
