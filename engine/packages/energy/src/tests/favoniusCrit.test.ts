/**
 * Favonius CRITs: which hits can trigger it (kqmsim favonius.go: the active wielder's own damaging
 * CRIT hits; Lunar and Stellar Swirl reactions CRIT, kqmsim lunarcharged.go/stellarswirl.go) and
 * each hit's own CRIT chance through the cooldown
 */

import type { SimHit } from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { critContexts, favoniusTriggers } from '../favoniusCrit'
import { favoniusHit } from '../weaponTriggers'

const hit = (path: string[], onField: CharacterKey = 'Faruzan'): SimHit =>
  ({
    t: 0,
    characterKey: 'Faruzan',
    onField,
    path,
    tag: 'other',
    element: 'anemo',
    label: path.join('.'),
  }) as SimHit

describe('Favonius hits', () => {
  it('counts Stellar Swirl and its vortexes, as Lunar reactions', () => {
    expect(favoniusHit(hit(['skill', 'skillDmg']))).toBe(true)
    expect(favoniusHit(hit(['reaction', 'stellarswirl']))).toBe(true)
    expect(favoniusHit(hit(['reaction', 'stellarswirl_vortex2']))).toBe(true)
    expect(favoniusHit(hit(['reaction', 'lunarcharged']))).toBe(true)
  })

  it('leaves out reactions that cannot CRIT, markers and hits off the field', () => {
    expect(favoniusHit(hit(['reaction', 'cryoSwirl']))).toBe(false)
    expect(favoniusHit(hit(['_reaction', 'stellarSwirl']))).toBe(false)
    expect(favoniusHit(hit(['skill', 'skillDmg'], 'Anastasya'))).toBe(false)
  })
})

describe('Favonius triggers', () => {
  const trace = { frames: 1200, repeat: false }
  const settings = { favoniusCrit: { own: 0.3, swirl: 0.9 } }

  it("takes each hit's CRIT chance, a trigger holding the cooldown (R5: 6 s, 100%)", () => {
    const triggers = favoniusTriggers(
      trace,
      settings,
      'Faruzan',
      [
        { frame: 14, crit: 'own' },
        { frame: 17, crit: 'swirl' },
        // (past the cooldown of a trigger on the first hit, not the second's: 14 + 360, 17 + 360)
        { frame: 375, crit: 'own' },
      ],
      5
    )
    expect(triggers.map((t) => t.frame)).toEqual([14, 17, 375])
    expect(triggers[0].chance).toBeCloseTo(0.3, 9)
    expect(triggers[1].chance).toBeCloseTo(0.7 * 0.9, 9)
    // (ready again unless the second hit triggered it: 1 − 0.63)
    expect(triggers[2].chance).toBeCloseTo((1 - 0.63) * 0.3, 9)
  })

  it('assumes 50% for a hit whose CRIT chance is not known, and R1 triggers 60% of CRITs', () => {
    const [first] = favoniusTriggers(
      trace,
      {},
      'Faruzan',
      [{ frame: 14, crit: 'own' }],
      1
    )
    expect(first.chance).toBeCloseTo(0.5 * 0.6, 9)
    const [kokomi] = favoniusTriggers(
      { frames: 600, repeat: false },
      {},
      'SangonomiyaKokomi',
      [{ frame: 14 }],
      5
    )
    expect(kokomi.chance).toBe(0)
  })
})

describe('a zero-damage hit (`damage: false`)', () => {
  it('keeps its own CRIT for Favonius, though no attack of its own is listed', () => {
    const sim = simulateRotation({
      rotation: parseRotation('Zibai E N4', [
        { characterKey: 'Zibai', name: 'Zibai' },
      ]),
      members: ['Zibai'],
      elements: { Zibai: 'geo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
    } as never)
    const cast = sim.hits.find((h) => h.damage === false)!
    expect(cast.path).toEqual(['skill', 'castDmg'])
    expect(favoniusHit(cast)).toBe(true)
    expect(
      rotationAttacks(sim).Zibai!.some(
        (a) => a.path.join('.') === 'skill.castDmg'
      )
    ).toBe(false)
    const { critOf, critHits } = critContexts(sim, {
      current: () => undefined,
      explicitGear: false,
    })
    const key = critOf(cast)
    expect(key).toBeDefined()
    expect(critHits.find((h) => h.key === key)?.attack.path).toEqual([
      'skill',
      'castDmg',
    ])
  })
})
