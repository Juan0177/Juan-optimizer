import type { TeamEnergyEvent, TeamEnergyTrace } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import { energyGauges } from '../energyTimeline'

const members = ['Bennett', 'Xiangling'] as const
const cast = (frame: number): TeamEnergyEvent => ({
  kind: 'burst',
  frame,
  character: 'Bennett',
  amount: 60,
})
const particles = (
  frame: number,
  amount: number,
  extra: { turret?: true } = {}
): TeamEnergyEvent => ({
  kind: 'particle',
  frame,
  amount,
  catcher: 'Bennett',
  element: 'pyro',
  source: 'Bennett',
  ...extra,
})
const trace = (events: TeamEnergyEvent[]): TeamEnergyTrace => ({
  members: [...members],
  frames: 1200,
  repeat: false,
  active: [{ frame: 0, character: 'Bennett' }],
  events,
})
const settings = () => ({
  ...defaultEnergyCalculator(members, 20),
  enemyParticles: 0,
})

describe('energy gauges', () => {
  it('follows each gain at the member ER, capped at a full gauge, and empties at the cast', () => {
    const { gauges, shortfalls } = energyGauges(
      trace([cast(0), particles(100, 4), particles(200, 4)]),
      settings(),
      {},
      { Bennett: 2 },
      false
    )
    const gauge = gauges.Bennett!
    expect(gauge.capacity).toBe(60)
    expect(gauge.casts[0]).toMatchObject({ frame: 0, energy: 60, short: 0 })
    // 4 same-element particles caught: 4 × 3 × 200% = 24 each
    expect(gauge.points.at(-1)?.energy).toBeCloseTo(48)
    expect(gauge.arrivals.map((a) => [a.frame, a.caught])).toEqual([
      [100, true],
      [200, true],
    ])
    expect(shortfalls).toEqual([])
    // the other member, off the field: 4 × 3 × 0.8 at 100% ER
    expect(gauges.Xiangling?.arrivals[0]?.energy).toBeCloseTo(9.6)
  })

  it('waits for what is already on its way, not for what the party would do after the cast', () => {
    const { shortfalls } = energyGauges(
      trace([
        cast(0),
        particles(100, 10),
        // (made at 180, before the cast at 200, it arrives after it: on its way)
        particles(260, 4),
        cast(200),
        // (made after the cast: it would not come while the Burst waits)
        particles(400, 10),
      ]),
      settings(),
      {},
      { Bennett: 1.5 },
      true
    )
    // from empty, the first cast has nothing on its way
    expect(shortfalls[0]).toMatchObject({
      character: 'Bennett',
      cast: 0,
      wait: Number.POSITIVE_INFINITY,
    })
    // at 200: 10 × 3 × 1.5 = 45; the 4 on their way give 18 at 260
    expect(shortfalls[1]).toMatchObject({ cast: 1, frame: 200, wait: 60 })
    expect(shortfalls[1]!.short).toBeCloseTo(15)
  })

  it('counts a turret as giving whatever the party does', () => {
    const { shortfalls } = energyGauges(
      trace([
        cast(0),
        particles(100, 4),
        cast(200),
        particles(500, 20, { turret: true }),
      ]),
      settings(),
      {},
      { Bennett: 1 },
      false
    )
    expect(shortfalls).toHaveLength(1)
    expect(shortfalls[0]).toMatchObject({ cast: 1, frame: 200, wait: 300 })
  })
})
