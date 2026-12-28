import { describe, expect, it } from 'vitest'
import type { PlayProbe } from '../playLeans'
import {
  amountIn,
  leanAt,
  leanSlopes,
  measureLeans,
  openIn,
  probesOf,
  spanOf,
} from '../playLeans'

/** A stat the play may answer to: how much of it the team has, and what a step of it is */
const probe = (stat: number, at = 1, step = 0.2): PlayProbe => ({
  from: [[stat, 1]],
  at,
  step,
  member: `m${stat}`,
  stat: 'hp_',
})

/** A play that answers to these stats: what each gains it, by the steps more of it */
const playOf = (answers: Record<number, (steps: number) => number>) => {
  const asked: { stats: number[]; times: number }[] = []
  return {
    asked,
    gainWith: (probes: readonly PlayProbe[], times: number) => {
      const stats = probes.map(({ from }) => from[0][0])
      asked.push({ stats, times })
      return stats.reduce((sum, stat) => sum + (answers[stat]?.(times) ?? 0), 0)
    },
  }
}

describe('how much more than it is told to a team may do', () => {
  it('is less the more plays with random hits are averaged, never nothing', () => {
    expect(openIn(0.03, 1)).toBe(0.03)
    expect(openIn(0.03, 2)).toBeCloseTo(0.015, 12)
    expect(openIn(0.03, 64)).toBeGreaterThan(0)
    expect(openIn(0.03, 64)).toBeLessThan(0.002)
  })
})

describe('what a rotation gains by the stats its play reads', () => {
  it('nothing the play answers to: asked once with less and once with more of all', () => {
    const { asked, gainWith } = playOf({})
    expect(
      measureLeans(
        [0, 1, 2, 3].map((k) => probe(k)),
        gainWith
      )
    ).toEqual([])
    expect(asked).toHaveLength(2)
  })

  it('one stat of eight that matters is found among them', () => {
    const { asked, gainWith } = playOf({ 5: (x) => 0.001 * x })
    const leans = measureLeans(
      Array.from({ length: 8 }, (_, k) => probe(k)),
      gainWith
    )
    expect(leans).toHaveLength(1)
    expect(leans[0].from).toEqual([[5, 1]])
    expect(leans[0].gains.map((x) => +x.toFixed(6))).toEqual([-0.002, 0, 0.002])
    // (all of them, then each: most stats matter where one does)
    expect(asked.map(({ stats }) => stats.length)).toEqual([
      8,
      8,
      ...Array(16).fill(1),
    ])
  })

  it('a stat alone is asked no more than once each way before it is asked closer', () => {
    const { asked, gainWith } = playOf({ 0: (x) => 0.001 * x })
    expect(measureLeans([probe(0)], gainWith)).toHaveLength(1)
    expect(asked).toHaveLength(2)
  })

  it('a stat that matters much is asked closer, and counts from what the team has', () => {
    const { gainWith } = playOf({ 0: (x) => (x < 0 ? 0.02 * x : 0) })
    const [{ gains, step }] = measureLeans([probe(0)], gainWith)
    expect(step).toBe(0.2)
    expect(gains).toHaveLength(5)
    expect(gains[2]).toBe(0)
    expect(gains[0]).toBeLessThan(gains[1])
    expect(gains[1]).toBeLessThan(0)
    expect(gains[4]).toBeGreaterThanOrEqual(gains[3])
  })

  it('a stat none of the pieces worn gives is only asked with more', () => {
    const { asked, gainWith } = playOf({ 0: (x) => 0.001 * x })
    const [{ gains }] = measureLeans([probe(0, 0)], gainWith)
    expect(asked.every(({ times }) => times > 0)).toBe(true)
    expect(gains).toEqual([0, 0, 0.002])
  })

  const lean = {
    from: [[1, 2]] as const,
    at: 1,
    step: 0.5,
    gains: [-0.1, 0, 0.3],
  }

  it('between two points a straight line, past the ends no more than there', () => {
    const at = (stat: number) => leanAt([lean], Float64Array.of(9, stat))
    expect(at(0.5)).toBeCloseTo(0)
    expect(at(0.75)).toBeCloseTo(0.3)
    expect(at(0.625)).toBeCloseTo(0.15)
    expect(at(0.375)).toBeCloseTo(-0.05)
    expect(at(5)).toBeCloseTo(0.3)
    expect(at(0)).toBeCloseTo(-0.1)
  })

  it('its slope is what the line rises by a stat, none past the ends', () => {
    const slopeAt = (stat: number) => {
      let sum = 0
      leanSlopes([lean], Float64Array.of(9, stat), (k, slope) => {
        expect(k).toBe(1)
        sum += slope
      })
      return sum
    }
    for (const stat of [0.3, 0.4, 0.6, 0.7]) {
      const [low, high] = [-1e-4, 1e-4].map((d) =>
        leanAt([lean], Float64Array.of(9, stat + d))
      )
      expect(slopeAt(stat)).toBeCloseTo((high - low) / 2e-4)
    }
    expect(slopeAt(3)).toBe(0)
    expect(slopeAt(0.1)).toBe(0)
  })

  it('its table goes over so much of the stat, of which a team has some', () => {
    expect(spanOf(lean)).toBe(1)
    expect(amountIn(lean, Float64Array.of(9, 0.75))).toBe(1.5)
  })
})

describe('the stats a play is asked about', () => {
  const columns: Record<string, number> = { hp_: 0, hp: 1, critRate_: 2 }
  const stats = Float64Array.of(0.4, 5000, 0.3)
  const given = ({ stat }: { stat: string }) =>
    stat in columns
      ? { column: columns[stat], most: stat === 'hp' ? 1000 : 0.1 }
      : undefined
  const read = (stat: string, base?: number) => ({ member: 'm', stat, base })

  it('Max HP is one stat: a share of the base, and a flat amount', () => {
    const [probe, ...rest] = probesOf(
      [read('hp_', 10_000), read('hp', 10_000)],
      stats,
      given
    )
    expect(rest).toEqual([])
    expect(probe).toMatchObject({ member: 'm', stat: 'hp_' })
    expect(probe.from).toEqual([
      [0, 1],
      [1, 1e-4],
    ])
    expect(probe.at).toBeCloseTo(0.9)
    // (a share of the most a piece gives of either)
    expect(probe.step).toBeCloseTo(0.06)
  })

  it('a stat that no piece gives is not asked about', () => {
    const probes = probesOf([read('critRate_'), read('heal_')], stats, given)
    expect(probes.map(({ stat }) => stat)).toEqual(['critRate_'])
  })
})
