/**
 * Effects of picking up Elemental Particles (`particleWatch.ts`): Barbara's A4, Razor's C1 and
 * Crescent Pike, from the particles the party's own attacks make.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { turretParticles } from '../../kits/common'
import type { KitModel } from '../../types'
import { elementsOf, hitsOf, play } from '../kit'

/** `key`'s stand-in: its Skill makes a particle at each of these frames */
const maker = (characterKey: CharacterKey, at: number[]): KitModel => ({
  characterKey,
  element: elementsOf([characterKey])[characterKey],
  source: 'test',
  act(ctx, _state, action) {
    if (action.kind === 'skill') for (const t of at) turretParticles(ctx, t, 1)
    return { frames: 1 }
  },
})
/** Particles arrive so long after the hit that makes them */
const TRAVEL = 100

describe("Barbara's A4", () => {
  /** How long the Melody Loop heals, in seconds, with this many particles picked up */
  const loop = (particles: number) => {
    const sim = play('Fischl E -> Barbara E W30', ['Fischl', 'Barbara'], {
      kits: {
        ...kitModels,
        Fischl: maker(
          'Fischl',
          Array.from({ length: particles }, (_, i) => 200 + i)
        ),
      },
    })
    const heals = sim.hits.filter(
      (h) => h.path[0] === '_heal' && h.path[1] === 'skill'
    )
    return (heals.at(-1)!.t - heals[0].t) / 60
  }

  it('lengthens the Melody Loop by a second per particle, five at most', () => {
    const base = loop(0)
    expect(loop(1) - base).toBeLessThanOrEqual(5)
    // (it heals every 5 s: the fifth second brings one more heal, a sixth nothing)
    expect(loop(5) - base).toBe(5)
    expect(loop(9) - base).toBe(5)
  })
})

describe('on-field pickups', () => {
  it("Razor's C1: DMG for 8 s from the pickup, only on the field", () => {
    const buffs = (text: string) => {
      const sim = play(text, ['Fischl', 'Razor'], {
        cons: { Razor: 1 },
        kits: { ...kitModels, Fischl: maker('Fischl', [150]) },
      })
      return sim.buffWindows
        .filter((w) => w.path.join('.') === 'Razor.C1' && w.end > w.start)
        .map((w) => [w.start, w.value])
    }
    expect(buffs('Fischl E -> Razor W10')).toEqual([[150 + TRAVEL, 'on']])
    expect(buffs('Fischl E W10 -> Razor W1')).toEqual([])
  })

  it('Crescent Pike: extra hits for 5 s after a pickup', () => {
    const sim = play(
      'Fischl E -> Xiangling W2 N5 N5 N5 N5',
      ['Fischl', 'Xiangling'],
      {
        kits: { ...kitModels, Fischl: maker('Fischl', [20]) },
        gear: { Xiangling: { weapon: 'CrescentPike', refinement: 1 } },
      }
    )
    const extra = sim.hits.filter((h) => h.path[0] === 'weapon:CrescentPike')
    const normals = hitsOf(sim, 'Xiangling').filter((h) => h.tag === 'normal')
    const from = 20 + TRAVEL
    const covered = normals.filter((h) => h.t > from && h.t <= from + 300)
    expect(covered.length).toBeGreaterThan(0)
    expect(extra.length).toBeGreaterThanOrEqual(covered.length)
    expect(extra.length).toBeLessThan(normals.length)
  })
})
