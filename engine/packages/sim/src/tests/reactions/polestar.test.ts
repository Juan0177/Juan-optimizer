import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { KitModel, SimContext } from '../../types'

describe('Polestar stacks', () => {
  it('counts Polestar applications on each character clock and pauses recipient and target buffs independently', () => {
    const source: KitModel = {
      characterKey: 'Mitya',
      element: 'electro',
      source: 'test',
      onStart(c) {
        c.hit(0, {
          path: ['skill', 'probe'],
          tag: 'skill',
          element: 'electro',
          applies: true,
          durability: 100,
          icd: 'none',
          label: 'Electro aura',
        })
      },
      act: () => ({ frames: 1 }),
    }
    const cryo: KitModel = {
      characterKey: 'Kaeya',
      element: 'cryo',
      source: 'test',
      act(c) {
        for (const t of [1, 2, 8, 13])
          c.hit(t, {
            path: ['skill', 'probe'],
            tag: 'skill',
            element: 'cryo',
            applies: true,
            icd: 'none',
            label: 'Cryo probe',
          })
        c.hit(3, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 5,
          enemyAnimationPause: 10,
          label: 'Independent pauses',
        })
        return { frames: 300 }
      },
    }
    const members = ['Kaeya', 'Mitya'] as const
    const sim = simulateRotation({
      rotation: parseRotation(
        'Kaeya E',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: [...members],
      elements: { Kaeya: 'cryo', Mitya: 'electro' },
      constellations: {},
      kits: { Kaeya: cryo, Mitya: source },
      repeats: 1,
      keep: 'all',
    })
    const stacks = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'reaction.polestarStacks'
    )
    expect(stacks.map((w) => w.value)).toEqual(['0', '2'])
    expect(stacks.every((w) => w.hitlag === 'recipient')).toBe(true)
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'reaction.oppInsidePole')
        .every((w) => w.hitlag === 'enemy')
    ).toBe(true)
  })

  it("Anastasya's Lament for the Lost adds 1 Polestar stack to each Field record (7.3 beta)", () => {
    const stacksWith = (members: CharacterKey[]) => {
      const sim = simulateRotation({
        rotation: parseRotation(
          'Kaeya E -> Mitya E W8',
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
        constellations: {},
        repeats: 1,
        keep: 'all',
      })
      return sim.buffWindows
        .filter((w) => w.path.join('.') === 'reaction.polestarStacks')
        .map((w) => Number(w.value))
    }
    const without = stacksWith(['Kaeya', 'Mitya'])
    const withAna = stacksWith(['Kaeya', 'Mitya', 'Anastasya'])
    expect(without.length).toBeGreaterThan(0)
    expect(withAna).toEqual(without.map((n) => Math.min(12, n + 1)))
  })
})

describe('Polestar Field', () => {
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
