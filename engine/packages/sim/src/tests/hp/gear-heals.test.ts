/**
 * Gear that heals or counts heals (`sim/src/health.ts`): Song of Days Past's 4-piece, Ocean-Hued
 * Clam's bubble, Traveling Doctor's 4-piece and The Black Sword, against the game text and kqmsim.
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { SimulationResult } from '../../simulationTypes'
import type {
  KitModel,
  RotationCalculation,
  SimContext,
  SimGear,
} from '../../types'
import { play } from '../kit'

/** 20000 Max HP, 50% CRIT Rate, no other stats, every sheet value 3000 */
const calculate: RotationCalculation = (_k, path) => {
  const key = path.join('.')
  if (key === 'total.hp') return 20000
  if (key === 'total.critRate_') return 0.5
  return path[0] === 'total' ? 0 : 3000
}

type Step = (c: SimContext) => void
type Steps = Partial<Record<string, [number, Step][]>>
/** A test kit: each action runs its steps (frames from its start), 60 frames long */
const kit = (characterKey: CharacterKey, steps: Steps): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(ctx, _s, action) {
    for (const [at, step] of steps[action.kind] ?? []) ctx.at(at, step)
    return { frames: 60 }
  },
})
const hit =
  (label: string, tag: 'normal' | 'skill' = 'normal'): Step =>
  (c) =>
    c.hit(0, { path: [tag, 'dmg'], tag, element: 'pyro', label })
const heal =
  (target: CharacterKey, amount: number): Step =>
  (c) =>
    c.healAmount('Bennett', target, amount)

const run = (
  text: string,
  steps: { Xiangling?: Steps; Bennett?: Steps },
  gear: Partial<Record<CharacterKey, SimGear>>
) =>
  play(text, ['Xiangling', 'Bennett'], {
    kits: {
      Xiangling: kit('Xiangling', steps.Xiangling ?? {}),
      Bennett: kit('Bennett', steps.Bennett ?? {}),
    },
    gear,
    calculate,
  })

describe('Song of Days Past 4pc', () => {
  const song = (sim: SimulationResult) =>
    sim.hits
      .filter((h) => h.label === 'hit')
      .map(
        (h) =>
          h.states?.find((s) => s.path.join('.') === 'SongOfDaysPast.healing')
            ?.value ?? '-'
      )
  const normals: Steps = {
    normal: [0, 5, 10, 15, 20, 25, 30].map((at) => [at, hit('hit')]),
  }

  it('records the wearer’s heals (overflow included) for 6 s, then the active member’s next 5 hits get 8% of it', () => {
    const sim = run(
      'Bennett E -> Xiangling W6 N1',
      {
        Bennett: {
          skill: [
            [0, heal('Xiangling', 4500)],
            [10, heal('Bennett', 3000)],
          ],
        },
        Xiangling: normals,
      },
      { Bennett: { sets: { SongOfDaysPast: 4 } } }
    )
    expect(song(sim)).toEqual([
      '8000',
      '8000',
      '8000',
      '8000',
      '8000',
      '-',
      '-',
    ])
    expect(
      sim.hits
        .find((h) => h.label === 'hit')
        ?.states?.find((s) => s.path[0] === 'SongOfDaysPast')?.owner
    ).toBe('Bennett')
  })

  it('records up to 15,000; nothing before the Yearning ends', () => {
    const sim = run(
      'Bennett E -> Xiangling N1 W6 N1',
      {
        Bennett: { skill: [[0, heal('Xiangling', 20000)]] },
        Xiangling: { normal: [[0, hit('hit')]] },
      },
      { Bennett: { sets: { SongOfDaysPast: 4 } } }
    )
    expect(song(sim)).toEqual(['-', '15000'])
  })
})

describe('Ocean-Hued Clam 4pc', () => {
  it('counts a heal once per member healed, and heals without a sheet node by their amount (overflow included)', () => {
    const sim = run(
      'Bennett E W4',
      {
        Bennett: {
          skill: [
            [
              0,
              (c) =>
                c.hit(0, {
                  path: ['_heal', 'skill', 'heal'],
                  tag: 'other',
                  element: 'physical',
                  healTargets: ['Xiangling', 'Bennett'],
                  label: 'Party heal',
                }),
            ],
            [30, (c) => c.healPercent('Bennett', 0.1, ['Xiangling'])],
          ],
        },
      },
      { Bennett: { sets: { OceanHuedClam: 4 } } }
    )
    const bubble = sim.hits.find(
      (h) => h.path.join('.') === 'artifact:OceanHuedClam.heal'
    )
    expect(bubble?.healing).toEqual([
      { path: ['skill', 'heal'], count: 2 },
      { path: ['_amount'], count: 2000 },
    ])
  })
})

describe('Traveling Doctor 4pc', () => {
  it('a Burst heals the wearer 20% of its Max HP', () => {
    const sim = run(
      'Xiangling E Q W1',
      { Xiangling: { skill: [[0, (c) => c.drainHp('Xiangling', 0.5)]] } },
      { Xiangling: { sets: { TravelingDoctor: 4 } } }
    )
    const heals = sim.hits
      .filter(
        (h) =>
          h.path.join('.') === '_marker.healed' &&
          h.characterKey === 'Xiangling'
      )
      .map((h) => [h.hpChange?.source, h.hpChange?.amount])
    expect(heals).toEqual([['Xiangling', 4000]])
  })
})

describe('The Black Sword', () => {
  it('heals on an expected CRIT of its Normal hits on the field, once per 5 s of its clock', () => {
    const sim = run(
      'Xiangling N1 W5 N1',
      {
        Xiangling: {
          normal: [
            [0, hit('hit', 'skill')],
            [5, hit('hit')],
            [10, hit('hit')],
            [15, hit('hit')],
            [20, hit('hit')],
          ],
        },
      },
      { Xiangling: { weapon: 'TheBlackSword', refinement: 1 } }
    )
    const hits = sim.hits.filter((h) => h.label === 'hit').map((h) => h.t)
    const heals = sim.hits
      .filter((h) => h.path.join('.') === '_heal.weapon:TheBlackSword.heal')
      .map((h) => h.t)
    // (50% CRIT Rate: the second Normal hit; the next one after 5 s, the second Normal hit then)
    expect(heals).toEqual([hits[2], hits[7]])
  })
})
