/**
 * Kits that react to a member's HP falling, on tracked HP (`sim/src/health.ts`): Bennett's C2,
 * Dehya's A4 and Noelle's A1, against the game text and kqmsim.
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { SimulationResult } from '../../simulationTypes'
import type { HpChange, KitModel, RotationCalculation } from '../../types'
import { play } from '../kit'

/** 20000 Max HP, no other stats, every sheet value 3000 unless given (by path) */
const calc =
  (values: Record<string, number> = {}): RotationCalculation =>
  (_k, path) => {
    const key = path.join('.')
    if (key in values) return values[key]
    if (key === 'total.hp') return 20000
    return path[0] === 'total' ? 0 : 3000
  }

const END = Number.MAX_SAFE_INTEGER

/** A member's tracked HP changes of a kind, with their frames */
const changes = (
  sim: SimulationResult,
  member: CharacterKey,
  kind: 'drain' | 'heal'
) =>
  sim.hits
    .filter(
      (h) =>
        h.characterKey === member &&
        h.path.join('.') === `_marker.hpChange.${kind}`
    )
    .map((h) => ({ t: h.t, ...(h.hpChange as HpChange) }))

/** A member who drains `target` at given frames (and does nothing else) */
const drainer = (
  characterKey: CharacterKey,
  target: CharacterKey,
  drains: { t: number; fraction: number }[]
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  onStart(c) {
    for (const d of drains) c.at(d.t, (at) => at.drainHp(target, d.fraction))
  },
  act: () => ({ frames: 30 }),
})

describe('Bennett', () => {
  it('C2 from his starting HP: +30% ER below 70%, off at full HP (untracked HP is full)', () => {
    const state = (sim: SimulationResult) =>
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Bennett.underHP')
        .map((w) => [w.start, w.end, w.value])
    expect(
      state(
        play('Bennett W1', ['Bennett'], {
          calculate: calc(),
          startHp: { Bennett: 0.6 },
        })
      )
    ).toEqual([[0, END, 'underHP']])
    expect(state(play('Bennett W1', ['Bennett']))).toEqual([[0, END, '']])
  })
})

describe('Dehya', () => {
  const heals = {
    'display.passive2.initialHeal': 4000,
    'display.passive2.dotHeal': 1200,
  }

  it('A4: below 40% HP she heals 20% of her Max HP, then 6% every 2 s, 5 times; starting below it counts (kqmsim dehya/asc.go)', () => {
    const sim = play('Dehya W12', ['Dehya'], {
      calculate: calc(heals),
      startHp: { Dehya: 0.3 },
    })
    const healed = changes(sim, 'Dehya', 'heal')
    expect(healed.map((h) => h.t)).toEqual([0, 120, 240, 360, 480, 600])
    expect(healed.map((h) => h.after)).toEqual(
      [0.5, 0.56, 0.62, 0.68, 0.74, 0.8].map((r) => expect.closeTo(r, 9))
    )
  })

  it('A4: on a drain that leaves her below 40%, once per 20 s', () => {
    const team: CharacterKey[] = ['Dehya', 'Bennett']
    const sim = play('Dehya W25', team, {
      calculate: calc(heals),
      kits: {
        ...kitModels,
        Bennett: drainer('Bennett', 'Dehya', [
          { t: 10, fraction: 0.65 },
          { t: 700, fraction: 0.5 },
          { t: 1300, fraction: 0.2 },
        ]),
      },
    })
    expect(
      sim.hits
        .filter((h) => h.path.join('.') === '_heal.passive2.initialHeal')
        .map((h) => h.t)
    ).toEqual([10, 1300])
  })
})

describe('Noelle', () => {
  const shields = (sim: SimulationResult) =>
    sim.hits
      .filter(
        (h) =>
          h.characterKey === 'Noelle' &&
          h.path[1] === 'shield' &&
          h.path[4] === 'NoelleA1'
      )
      .map((h) => [h.t, h.path[2], h.path[3]])

  it('A1: off the field, a 20 s shield on the active member when their HP falls below 30%, once per 60 s (kqmsim noelle/asc.go)', () => {
    const team: CharacterKey[] = ['HuTao', 'Noelle']
    const sim = play('HuTao E W17 E W1', team, {
      calculate: calc(),
      startHp: { HuTao: 0.4 },
    })
    const drains = changes(sim, 'HuTao', 'drain')
    expect(drains.map((d) => d.after)).toEqual([
      expect.closeTo(0.28),
      expect.closeTo(0.196),
    ])
    expect(shields(sim)).toEqual([[drains[0].t, '1200', 'HuTao']])
  })

  it('A1: from the start for an active member below 30%; never for Noelle on the field', () => {
    expect(
      shields(
        play('HuTao W1', ['HuTao', 'Noelle'], {
          calculate: calc(),
          startHp: { HuTao: 0.2 },
        })
      )
    ).toEqual([[0, '1200', 'HuTao']])
    expect(
      shields(
        play('Noelle W1', ['Noelle', 'HuTao'], {
          calculate: calc(),
          startHp: { Noelle: 0.2 },
        })
      )
    ).toEqual([])
  })
})
