import { describe, expect, it } from 'vitest'
import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'

const play = (text: string, constellation: number) => {
  const sim = simulateRotation({
    rotation: parseRotation(text, [{ characterKey: 'Noelle', name: 'Noelle' }]),
    members: ['Noelle'],
    elements: { Noelle: kitModels.Noelle!.element } as never,
    constellations: { Noelle: constellation },
    repeats: 1,
    keep: 'all',
    reactions: { onHit() {}, absorbAt: () => undefined },
  })
  const at = (path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)
  return {
    charged: sim.actions
      .filter((a) => a.characterKey === 'Noelle' && a.text === 'CA')
      .map((a) => a.start),
    spins: at('charged.spinningDmg'),
    finals: at('charged.finalDmg'),
    explosions: at('constellation4.dmg'),
    normals: at('normal.0'),
  }
}

const chain = `Noelle E W9.75 ${Array(8).fill('CA').join(' ')} N1`

describe('Noelle: Charged Attack spin', () => {
  it('keeps spinning through the C4 Breastplate burst (kqmsim frames)', () => {
    const { charged, spins, finals, explosions, normals } = play(chain, 4)
    expect(explosions).toEqual([720])
    expect(charged[2]).toBeLessThan(720)
    expect(charged[3] - charged[2]).toBe(29 + 13)
    expect(spins[0] - charged[0]).toBe(56 + 23)
    for (let i = 1; i < 8; i++) expect(spins[i] - charged[i]).toBe(23)
    expect(finals).toEqual([spins[7] + 45])
    expect(normals).toEqual([finals[0] + 120])
  })

  it('spins the same without C4', () => {
    const { charged, spins, explosions, finals } = play(chain, 0)
    expect(explosions).toEqual([])
    for (let i = 1; i < 8; i++) expect(spins[i] - charged[i]).toBe(23)
    expect(finals).toHaveLength(1)
  })
})
