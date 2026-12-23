/**
 * Gear that reads tracked HP (`sim/src/health.ts`): the threshold weapons and Berserker stamped on
 * the wielder's hits, and the HP-change stacks (Cashflow Supervision, Tome of the Eternal Flow,
 * Vermillion Hereafter), against the game text and kqmsim.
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
/** A test kit: each action runs its steps (frames from its start), 60 frames long */
const kit = (
  characterKey: CharacterKey,
  steps: Partial<Record<string, [number, Step][]>>
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(ctx, _s, action) {
    for (const [at, step] of steps[action.kind] ?? []) ctx.at(at, step)
    return { frames: 60 }
  },
})
const hit =
  (label: string, tag: 'skill' | 'charged' = 'skill'): Step =>
  (c) =>
    c.hit(0, { path: [tag, 'dmg'], tag, element: 'pyro', label })
const drain =
  (fraction: number): Step =>
  (c) =>
    c.drainHp('Xiangling', fraction)

const run = (
  steps: Partial<Record<string, [number, Step][]>>,
  gear: SimGear,
  options: { tracked?: boolean; startHp?: number; text?: string } = {}
) =>
  play(options.text ?? 'Xiangling E', ['Xiangling', 'Bennett'], {
    kits: { Xiangling: kit('Xiangling', steps), Bennett: kit('Bennett', {}) },
    gear: { Xiangling: gear },
    ...((options.tracked ?? true) && { calculate }),
    ...(options.startHp !== undefined && {
      startHp: { Xiangling: options.startHp },
    }),
  })

/** The state each labelled hit carries for `path` */
const stamped = (sim: SimulationResult, path: string) =>
  Object.fromEntries(
    sim.hits
      .filter((h) => h.label?.startsWith('hit '))
      .map((h) => [
        h.label,
        h.states?.find((s) => s.path.join('.') === path)?.value,
      ])
  )
const declared = (sim: SimulationResult, path: string) =>
  sim.buffWindows.some(
    (w) =>
      w.owner === 'Xiangling' && w.path.join('.') === path && w.end === w.start
  )
const values = (sim: SimulationResult, path: string) =>
  sim.buffWindows
    .filter(
      (w) => w.path.join('.') === path && w.value !== '' && w.end > w.start
    )
    .sort((a, b) => a.start - b.start)
    .map((w) => w.value)

describe('HP threshold gear: stamped on the wielder’s hits from its HP then', () => {
  const twoDrains = {
    skill: [
      [0, drain(0.4)],
      [10, hit('hit 1')],
      [20, drain(0.1)],
      [30, hit('hit 2')],
    ],
  } satisfies Partial<Record<string, [number, Step][]>>

  it('Staff of Homa: at or under 50% (60%: off, 50%: on); declared off', () => {
    const sim = run(twoDrains, { weapon: 'StaffOfHoma', refinement: 1 })
    const path = 'StaffOfHoma.RecklessCinnabar'
    expect(stamped(sim, path)).toEqual({ 'hit 1': '', 'hit 2': 'on' })
    expect(declared(sim, path)).toBe(true)
  })

  it('Staff of Homa: untracked HP is full (off), a starting HP under half is on', () => {
    const path = 'StaffOfHoma.RecklessCinnabar'
    const gear = { weapon: 'StaffOfHoma', refinement: 1 }
    const steps = { skill: [[10, hit('hit 1')]] } satisfies Partial<
      Record<string, [number, Step][]>
    >
    expect(stamped(run(steps, gear, { tracked: false }), path)).toEqual({
      'hit 1': '',
    })
    expect(stamped(run(steps, gear, { startHp: 0.4 }), path)).toEqual({
      'hit 1': 'on',
    })
  })

  it('Berserker 4pc: at or under 70%', () => {
    const sim = run(
      {
        skill: [
          [0, drain(0.25)],
          [10, hit('hit 1')],
          [20, drain(0.05)],
          [30, hit('hit 2')],
        ],
      },
      { sets: { Berserker: 4 } }
    )
    expect(stamped(sim, 'Berserker.hp')).toEqual({
      'hit 1': '',
      'hit 2': '70',
    })
  })

  it('Ferrous Shadow: at or under 70% at R1 … 90% at R5', () => {
    const steps = {
      skill: [
        [0, drain(0.2)],
        [10, hit('hit 1', 'charged')],
      ],
    } satisfies Partial<Record<string, [number, Step][]>>
    const at = (refinement: number) =>
      stamped(
        run(steps, { weapon: 'FerrousShadow', refinement }),
        'FerrousShadow.Unbending'
      )['hit 1']
    expect([1, 2, 3, 4, 5].map(at)).toEqual(['', '', 'on', 'on', 'on'])
  })

  it('Harbinger of Dawn: at or over 90% (untracked: full, on)', () => {
    const gear = { weapon: 'HarbingerOfDawn', refinement: 1 }
    const path = 'HarbingerOfDawn.SkyPiercingMight'
    const sim = run(
      {
        skill: [
          [0, drain(0.1)],
          [10, hit('hit 1')],
          [20, drain(0.05)],
          [30, hit('hit 2')],
        ],
      },
      gear
    )
    expect(stamped(sim, path)).toEqual({ 'hit 1': 'on', 'hit 2': '' })
    expect(
      stamped(
        run({ skill: [[10, hit('hit 1')]] }, gear, { tracked: false }),
        path
      )
    ).toEqual({ 'hit 1': 'on' })
  })

  it('an attack that keeps its stats has them from its HP then, whatever it is as it lands', () => {
    /** Queued at the start with the stats of that frame, it lands at 30 */
    const kept: Step = (c) =>
      c.hit(30, {
        path: ['skill', 'dmg'],
        tag: 'skill',
        element: 'pyro',
        label: 'hit 1',
        snapshotDelay: 0,
      })
    const at = (gear: SimGear, path: string, startHp?: number) =>
      stamped(
        run(
          {
            skill: [
              [0, kept],
              [10, drain(0.5)],
            ],
          },
          gear,
          { startHp }
        ),
        path
      )['hit 1']
    expect(
      at(
        { weapon: 'HarbingerOfDawn', refinement: 1 },
        'HarbingerOfDawn.SkyPiercingMight'
      )
    ).toBe('on')
    expect(at({ sets: { Berserker: 4 } }, 'Berserker.hp')).toBe('')
    expect(at({ sets: { Berserker: 4 } }, 'Berserker.hp', 0.6)).toBe('70')
  })
})

describe('HP-change stacks', () => {
  it('Cashflow Supervision: once per 0.3 s, the game’s 18 frames', () => {
    const sim = run(
      {
        skill: [
          [0, drain(0.05)],
          [18, drain(0.05)],
        ],
      },
      { weapon: 'CashflowSupervision', refinement: 1 }
    )
    expect(values(sim, 'CashflowSupervision.hpChanges')).toEqual(['1', '2'])
  })

  it('Tome of the Eternal Flow: its 0.3 s cooldown runs on the wielder’s clock (hitlag pauses it)', () => {
    const pause: Step = (c) =>
      c.hit(0, {
        path: ['_marker', 'hitlag'],
        tag: 'other',
        element: 'physical',
        animationPause: 5,
        label: 'pause',
      })
    const sim = run(
      {
        skill: [
          [0, drain(0.05)],
          [5, pause],
          [20, drain(0.05)],
          [40, drain(0.05)],
        ],
      },
      { weapon: 'TomeOfTheEternalFlow', refinement: 1 }
    )
    // (at 20 its clock is at 15: in the cooldown; at 40, 35: a second stack)
    const stacks = sim.buffWindows
      .filter(
        (w) =>
          w.path.join('.') === 'TomeOfTheEternalFlow.hpChanges' &&
          w.end > w.start
      )
      .sort((a, b) => a.start - b.start)
      .map((w) => [w.value, w.start])
    expect(stacks).toEqual([
      ['1', 1],
      ['2', 41],
    ])
  })

  it('Vermillion Hereafter: a stack per decrease of the wearer’s HP after its Burst, not from heals', () => {
    const heal: Step = (c) => c.healAmount('Xiangling', 'Xiangling', 500)
    const sim = run(
      {
        burst: [
          [10, drain(0.1)],
          [70, heal],
          [130, drain(0.1)],
        ],
      },
      { sets: { VermillionHereafter: 4 } },
      { text: 'Xiangling Q W3' }
    )
    expect(values(sim, 'VermillionHereafter.stacks')).toEqual(['1', '2'])
  })
})
