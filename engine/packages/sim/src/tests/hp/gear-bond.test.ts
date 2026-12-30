/**
 * Bond of Life gear on the core's Bond (`sim/src/health.ts`): Crimson Moon's Semblance, Finale of
 * the Deep, Flowing Purity, Silvershower Heartstrings and Fragment of Harmonic Whimsy, against the
 * game text and kqmsim.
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

/** 20000 Max HP, no other stats, every sheet value 3000 */
const calculate: RotationCalculation = (_k, path) =>
  path.join('.') === 'total.hp' ? 20000 : path[0] === 'total' ? 0 : 3000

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
  (label: string, tag: 'normal' | 'charged' = 'charged'): Step =>
  (c) =>
    c.hit(0, { path: [tag, 'dmg'], tag, element: 'pyro', label })
const heal =
  (amount: number): Step =>
  (c) =>
    c.healAmount('Bennett', 'Xiangling', amount)

const run = (
  text: string,
  xiangling: Steps,
  gear: SimGear,
  bennett: Steps = {}
) =>
  play(text, ['Xiangling', 'Bennett'], {
    kits: {
      Xiangling: kit('Xiangling', xiangling),
      Bennett: kit('Bennett', bennett),
    },
    gear: { Xiangling: gear },
    calculate,
  })

/** A conditional's windows up: [value, start, end] */
const windows = (sim: SimulationResult, path: string) =>
  sim.buffWindows
    .filter(
      (w) => w.path.join('.') === path && w.value !== '' && w.end > w.start
    )
    .sort((a, b) => a.start - b.start)
    .map((w) => [w.value, w.start, w.end])
const bondMarks = (sim: SimulationResult) =>
  sim.hits
    .filter((h) => h.path[0] === '_marker' && h.path[1] === 'bondOfLife')
    .map((h) => `${h.t}:${h.path[2]}`)

describe('Crimson Moon’s Semblance', () => {
  const crimson = { weapon: 'CrimsonMoonsSemblance', refinement: 1 }
  const states = (sim: SimulationResult) =>
    sim.hits
      .filter((h) => h.label === 'hit')
      .map(
        (h) =>
          h.states?.find(
            (s) => s.path.join('.') === 'CrimsonMoonsSemblance.bond'
          )?.value
      )

  it('a Charged Attack hit on the field gives 25% Max HP Bond, once per 14 s; DMG from the Bond before each hit', () => {
    const sim = run(
      'Xiangling CA W1 CA W13 CA W1',
      { charged: [[10, hit('hit')]] },
      crimson
    )
    const hits = sim.hits.filter((h) => h.label === 'hit').map((h) => h.t)
    expect(bondMarks(sim)).toEqual([`${hits[0]}:gain`, `${hits[2]}:gain`])
    // (its own Bond: 25% after the first, 50% after the third, '2' at 30% or more)
    expect(states(sim)).toEqual(['', '1', '1'])
    const after = run(
      'Xiangling CA W1 CA W13 CA W1 CA',
      { charged: [[10, hit('hit')]] },
      crimson
    )
    expect(states(after)).toEqual(['', '1', '1', '2'])
  })

  it('not from Normal hits, and a candidate grants no Bond of its own', () => {
    expect(
      bondMarks(
        run('Xiangling N1', { normal: [[10, hit('hit', 'normal')]] }, crimson)
      )
    ).toEqual([])
    const candidate = run(
      'Xiangling CA W1 CA',
      { charged: [[10, hit('hit')]] },
      {
        weapon: 'DullBlade',
        candidates: { weapons: ['CrimsonMoonsSemblance'] },
      }
    )
    expect(bondMarks(candidate)).toEqual([])
    expect(states(candidate)).toEqual(['', ''])
  })
})

describe('Finale of the Deep', () => {
  const finale = { weapon: 'FinaleOfTheDeep', refinement: 1 }
  it('ATK from the Bond cleared since it grew from 0, as a share of Max HP (a kit’s Bond with its own)', () => {
    // (its 25% and a kit's 25%: 50% of Max HP cleared, 10,000 HP)
    const sim = run(
      'Xiangling E -> Bennett E W1',
      { skill: [[1, (c) => c.addBond('Xiangling', 0.25)]] },
      finale,
      {
        skill: [
          [0, heal(6000)],
          [10, heal(6000)],
        ],
      }
    )
    expect(windows(sim, 'FinaleOfTheDeep.bond').map((w) => w[0])).toEqual([
      '50',
    ])
  })
  it('a kit clearing all of a large Bond: the cap', () => {
    const sim = run(
      'Xiangling E W1',
      {
        skill: [
          [1, (c) => c.addBond('Xiangling', 0.9)],
          [20, (c) => c.clearBond('Xiangling')],
        ],
      },
      finale
    )
    expect(windows(sim, 'FinaleOfTheDeep.bond')).toEqual([['max', 20, 920]])
  })
  it('a candidate: the first heal after its Skill clears its own 25%', () => {
    const sim = run(
      'Xiangling E -> Bennett E W1',
      {},
      { weapon: 'DullBlade', candidates: { weapons: ['FinaleOfTheDeep'] } },
      { skill: [[0, heal(100)]] }
    )
    expect(bondMarks(sim)).toEqual([])
    expect(windows(sim, 'FinaleOfTheDeep.bond').map((w) => w[0])).toEqual([
      'on',
    ])
  })
})

describe('Flowing Purity', () => {
  it('a heal that leaves part of its Bond: no bonus; the one that clears it: 15 s', () => {
    const sim = run(
      'Xiangling E -> Bennett E W1',
      {},
      { weapon: 'FlowingPurity', refinement: 1 },
      {
        skill: [
          [0, heal(3000)],
          [10, heal(3000)],
        ],
      }
    )
    const cleared = sim.hits.find(
      (h) => h.path.join('.') === '_marker.bondOfLife.clear'
    )?.t
    expect(windows(sim, 'FlowingPurity.bond')).toEqual([
      ['on', cleared, (cleared ?? 0) + 900],
    ])
  })
  it('a candidate: the first heal after its Skill', () => {
    const sim = run(
      'Xiangling E -> Bennett E W1',
      {},
      { weapon: 'DullBlade', candidates: { weapons: ['FlowingPurity'] } },
      { skill: [[0, heal(100)]] }
    )
    expect(windows(sim, 'FlowingPurity.bond').map((w) => w[0])).toEqual(['on'])
  })
})

describe('Finale of the Deep and Flowing Purity candidates with HP untracked', () => {
  // (no drain in the team: the run plays without the team's stats, so no heal marker)
  const untracked = (weapon: string, path: string) =>
    windows(
      play('Xiangling E -> Bennett E W1', ['Xiangling', 'Bennett'], {
        kits: {
          Xiangling: kit('Xiangling', {}),
          Bennett: kit('Bennett', {
            skill: [
              [
                0,
                (c) =>
                  c.hit(0, {
                    path: ['_heal', 'skill', 'heal'],
                    tag: 'other',
                    element: 'pyro',
                    label: 'heal',
                    healTargets: ['Xiangling'],
                  }),
              ],
            ],
          }),
        },
        gear: {
          Xiangling: { weapon: 'DullBlade', candidates: { weapons: [weapon] } },
        },
      }),
      path
    ).map((w) => w[0])
  it('the first heal hit on the holder after its Skill clears its own Bond', () => {
    expect(untracked('FinaleOfTheDeep', 'FinaleOfTheDeep.bond')).toEqual(['on'])
    expect(untracked('FlowingPurity', 'FlowingPurity.bond')).toEqual(['on'])
  })
})

describe('Silvershower Heartstrings', () => {
  it('a Remedy stack from Bond gains only: a heal clearing it is none', () => {
    const sim = run(
      'Xiangling W1 -> Bennett E W1',
      {},
      { weapon: 'SilvershowerHeartstrings', refinement: 1 },
      {
        skill: [
          [0, (c) => c.addBond('Xiangling', 0.1)],
          [10, heal(5000)],
        ],
      }
    )
    expect(bondMarks(sim).map((m) => m.split(':')[1])).toEqual([
      'gain',
      'clear',
    ])
    const gain = sim.hits.find(
      (h) => h.path.join('.') === '_marker.bondOfLife.gain'
    )?.t
    expect(windows(sim, 'SilvershowerHeartstrings.blessingStacks')).toEqual([
      ['1', gain, (gain ?? 0) + 1500],
    ])
  })
})

describe('Fragment of Harmonic Whimsy', () => {
  it('counts a change of the Bond from the next hit on, not on the hit that makes it', () => {
    const sim = run(
      'Xiangling E N1 CA N1 W7 N1',
      {
        skill: [[10, (c) => c.addBond('Xiangling', 1.3)]],
        charged: [[10, hit('CA')]],
        normal: [
          [10, hit('N1', 'normal')],
          [10, (c) => c.consumeBond('Xiangling', 0.1)],
        ],
      },
      {
        weapon: 'CrimsonMoonsSemblance',
        refinement: 1,
        sets: { FragmentOfHarmonicWhimsy: 4 },
      }
    )
    const stacks = sim.buffWindows.filter(
      (w) => w.path[0] === 'FragmentOfHarmonicWhimsy' && w.value !== ''
    )
    // (the Skill's Bond; the first Normal Attack's; the weapon's from the Charged Attack hit)
    expect(
      sim.hits
        .filter((h) => !h.path[0].startsWith('_'))
        .map((h) => [
          h.label,
          stacks.find((w) => w.start <= h.t && h.t < w.end)?.value,
        ])
    ).toEqual([
      ['N1', '1'],
      ['CA', '2'],
      ['N1', '3'],
      ['N1', undefined],
    ])
  })
})
