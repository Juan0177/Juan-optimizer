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

  it('marks flat Energy a weapon, set or kit gives, with who gave it, and labelled particles', () => {
    // (a player report: Alyosha's Frostbreath gave the others Energy the timeline left unmarked)
    const run = (weapon: string) =>
      energyGauges(
        trace([
          cast(0),
          {
            kind: 'weapon',
            frame: 100,
            character: 'Bennett',
            weapon: 'Frostbreath',
          },
          { kind: 'flat', frame: 150, amount: 10, character: 'Xiangling' },
          // (a trickle under 1 Energy stays unmarked)
          { kind: 'flat', frame: 160, amount: 0.2, character: 'Xiangling' },
          // (its chance on each hit after the first is what the earlier ones left: soon a trickle)
          ...[200, 202, 204, 206, 208, 210].map(
            (frame): TeamEnergyEvent => ({
              kind: 'favonius',
              frame,
              character: 'Bennett',
            })
          ),
        ]),
        settings(),
        { weapons: { Bennett: weapon as never }, refinements: { Bennett: 5 } },
        { Bennett: 1, Xiangling: 1 },
        false
      ).gauges
    const frostbreath = run('Frostbreath')
    expect(frostbreath.Xiangling?.arrivals).toEqual([
      expect.objectContaining({
        frame: 100,
        energy: 12,
        source: 'Bennett',
        item: { kind: 'weapon', key: 'Frostbreath' },
        caught: true,
        flat: true,
      }),
      expect.objectContaining({
        frame: 150,
        energy: 10,
        source: 'Xiangling',
        flat: true,
      }),
    ])
    // (its Energy goes to the others: none to its wielder)
    expect(frostbreath.Bennett?.arrivals).toEqual([])
    const favonius = run('FavoniusSword').Bennett?.arrivals ?? []
    expect(favonius.length).toBeGreaterThan(0)
    expect(favonius.length).toBeLessThan(6)
    for (const a of favonius) expect(a.energy).toBeGreaterThanOrEqual(1)
    // (an expected share: 3 clear particles of 2 Energy, on the field, at the trigger's chance)
    expect(favonius[0]?.energy).toBeCloseTo(6 * favonius[0]!.chance!)
    expect(favonius[0]).toMatchObject({
      source: 'Bennett',
      item: { kind: 'weapon', key: 'FavoniusSword' },
      caught: true,
    })
    expect(favonius[0]?.flat).toBeUndefined()
  })

  it('takes the Energy of Shimenawa’s Reminiscence only from a gauge that has all 15', () => {
    const drain = (frame: number): TeamEnergyEvent => ({
      kind: 'setDrain',
      frame,
      amount: 15,
      character: 'Bennett',
      set: 'ShimenawasReminiscence',
    })
    const played = (sets: Record<string, number>) =>
      energyGauges(
        trace([drain(10), cast(100), particles(200, 4), drain(300)]),
        settings(),
        { sets: { Bennett: sets } },
        { Bennett: 1 },
        false
      )
    const worn = played({ ShimenawasReminiscence: 4 })
    expect(worn.gauges.Bennett!.points.map((p) => p.energy)).toEqual([
      60, 45, 0, 12, 12,
    ])
    expect(worn.shortfalls[0]).toMatchObject({ frame: 100, short: 15 })
    const without = played({ ShimenawasReminiscence: 2 })
    expect(without.gauges.Bennett!.points.map((p) => p.energy)).toEqual([
      60, 0, 12,
    ])
    expect(without.shortfalls).toEqual([])
  })
})
