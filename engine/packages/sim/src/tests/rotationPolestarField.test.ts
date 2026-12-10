import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../kits'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'
import type { KitModel, SimContext } from '../types'

function run(
  members: CharacterKey[],
  text: string,
  kits: Partial<Record<CharacterKey, KitModel>>
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((m) => [m, kits[m]?.element])),
    constellations: {},
    repeats: 1,
    keep: 'all',
    kits,
  })
}

/** A member whose action applies `element` and records the radiance of every frame after it */
function probe(
  characterKey: CharacterKey,
  element: 'cryo' | 'electro' | 'physical',
  seen: Map<number, string | undefined>
): KitModel {
  return {
    characterKey,
    element: element === 'physical' ? 'cryo' : element,
    source: 'test',
    act(c) {
      if (element !== 'physical')
        c.hit(0, {
          path: ['skill', '0'],
          tag: 'skill',
          element,
          applies: true,
          label: element,
        })
      const sample = (at: SimContext) => {
        seen.set(at.now, at.radiance)
        if (at.now < 1200) at.at(1, sample)
      }
      c.at(0, sample)
      return { frames: 1 }
    },
  }
}

describe('Polestar Field', () => {
  it('Radiance: Stellar-Conduct outlasts the field by 2 s (dump Avatar_StarSuperconductor_Field_Out, StarMode_Timer)', () => {
    const seen = new Map<number, string | undefined>()
    const sim = run(['Odette', 'Fischl'], 'Odette E -> Fischl E W20', {
      Odette: probe('Odette', 'cryo', new Map()),
      Fischl: probe('Fischl', 'electro', seen),
    })
    const reaction = sim.hits.find(
      (h) => h.path.join('.') === '_reaction.stellarConduct'
    )!
    expect(reaction).toBeDefined()
    const fieldEnd = reaction.t + 360
    expect(seen.get(fieldEnd - 1)).toBe('conduct')
    expect(seen.get(fieldEnd + 119)).toBe('conduct')
    expect(seen.get(fieldEnd + 120)).toBeUndefined()
  })

  it("Mitya's Gradient Beacons make a Polestar Field without Cryo, until they expire (dump Avatar_Mitya_Shard_CreateShard)", () => {
    const seen = new Map<number, string | undefined>()
    const sim = run(['Fischl', 'Mitya'], 'Fischl E -> Mitya Q W20', {
      ...kitModels,
      Fischl: probe('Fischl', 'physical', seen),
    })
    expect(sim.hits.some((h) => h.path[1] === 'stellarConduct')).toBe(false)
    const q = sim.actions.find((a) => a.characterKey === 'Mitya')!
    // the Burst's 3 Beacons, 119 frames in, last 600; Radiance 2 s past them
    const beacons = q.start + 119
    expect(seen.get(beacons - 1)).toBeUndefined()
    expect(seen.get(beacons + 1)).toBe('conduct')
    expect(seen.get(beacons + 600 + 119)).toBe('conduct')
    expect(seen.get(beacons + 600 + 120)).toBeUndefined()
  })
})
