/**
 * The Energy Recharge a timeline asks for is the least that pays every Burst: played forward
 * event by event, the gauge is never short with it, and falls short with a little less.
 */
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamEnergyEvent, TeamEnergyTrace } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import { trackEnergyRecharge } from '../energyTimeline'
import type { GaugeEvent } from '../gaugeEvents'
import { gaugeEvents } from '../gaugeEvents'

const COST = 60
const FRAMES = 1200

/** Whether every Burst is paid at this ER (100%: 1), from an empty gauge or a full one, looping */
function pays(events: readonly GaugeEvent[], er: number, loops: boolean) {
  let energy = loops ? COST : 0
  for (let loop = 0; loop < (loops ? 20_000 : 1); loop++) {
    const before = energy
    for (const { cost, minimum, flat = 0, perEr = 0 } of events) {
      if (energy < (cost ?? minimum ?? 0) - 1e-6) return false
      energy = Math.min(
        COST,
        Math.max(0, energy - (cost ?? 0) + flat + perEr * er)
      )
    }
    if (loop && energy === before) return true
  }
  return true
}

const WEAPONS: (WeaponKey | undefined)[] = [
  undefined,
  'FavoniusSword',
  'KitainCrossSpear',
]
function randomTrace(seed: number) {
  let state = seed
  const random = () =>
    (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const at = () => Math.floor(random() * FRAMES)
  const loops = seed % 2 === 0
  const weapon = WEAPONS[seed % 3]
  const many = <T>(count: number, make: () => T) =>
    Array.from({ length: Math.ceil(random() * count) }, make)
  const events: TeamEnergyEvent[] = [
    ...many(
      14,
      (): TeamEnergyEvent => ({
        kind: 'particle',
        frame: at(),
        amount: 1 + random() * 4,
        catcher: random() < 0.6 ? 'Bennett' : 'Xiangling',
        element: random() < 0.6 ? 'pyro' : random() < 0.5 ? 'hydro' : undefined,
      })
    ),
    ...many(
      3,
      (): TeamEnergyEvent => ({
        kind: 'flat',
        frame: at(),
        amount: random() * 6,
        character: 'Bennett',
      })
    ),
    ...many(
      4,
      (): TeamEnergyEvent => ({
        kind: 'favonius',
        frame: at(),
        character: 'Bennett',
      })
    ),
    ...many(
      3,
      (): TeamEnergyEvent => ({
        kind: 'weapon',
        frame: at(),
        character: 'Bennett',
        weapon: 'KitainCrossSpear',
      })
    ),
    // (a Burst that takes its Energy at once, or a few frames after it)
    ...[FRAMES * 0.45, FRAMES * 0.95].slice(seed % 4 === 1 ? 1 : 0).map(
      (frame): TeamEnergyEvent => ({
        kind: 'burst',
        frame: Math.floor(frame + random() * 40),
        character: 'Bennett',
        amount: COST,
        ...(random() < 0.3 && { drainDelay: 5 }),
      })
    ),
  ]
  const trace: TeamEnergyTrace = {
    members: ['Bennett', 'Xiangling'],
    frames: FRAMES,
    repeat: loops,
    active: [
      { frame: 0, character: 'Bennett' },
      { frame: 700, character: 'Xiangling' },
    ],
    events: events.sort((a, b) => a.frame - b.frame),
  }
  return { loops, trace, weapon }
}

describe('the Energy Recharge a timeline asks for', () => {
  it('is the least that pays every Burst', () => {
    const settings = {
      ...defaultEnergyCalculator(['Bennett', 'Xiangling'], FRAMES / 60),
      enemyParticles: 0,
    }
    let asked = 0
    for (let seed = 1; seed <= 400; seed++) {
      const { loops, trace, weapon } = randomTrace(seed)
      const loadout = {
        weapons: { Bennett: weapon },
        refinements: { Bennett: 5 },
      }
      const { required } = trackEnergyRecharge(trace, settings, loadout, !loops)
        .Bennett!
      const events = gaugeEvents(trace, settings, loadout).get('Bennett')!
      if (!Number.isFinite(required)) {
        expect(pays(events, 10_000, loops), `${seed}`).toBe(false)
        continue
      }
      // (it has its first Burst wait for its Energy: no fixed ER pays it)
      if (trackEnergyRecharge(trace, settings, loadout, !loops).Bennett!.waits)
        continue
      expect(pays(events, required / 100, loops), `${seed}: ${required}`).toBe(
        true
      )
      if (required === 100) continue
      asked++
      expect(
        pays(events, required / 100 - 0.0011, loops),
        `${seed}: less than ${required}`
      ).toBe(false)
    }
    expect(asked).toBeGreaterThan(100)
  })
})
