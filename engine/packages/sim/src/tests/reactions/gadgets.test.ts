/**
 * Gadgets by the enemy that take an element: Lynette's Bogglecat Box and the Dendro Traveler's Lea
 * Lotus Lamp, from the first attack that touches them, from what a Swirl spreads, or from an aura
 * the box finds at its checks.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { KitModel, SimHit } from '../../types'
import { elementsOf, hitsOf, play } from '../kit'

interface Attack {
  /** Frames after the Burst starts (negative: that long before it, from the party's first turn) */
  at: number
  element: SimHit['element']
  by?: CharacterKey
  path?: string[]
}

/** The Burst of `key` with attacks of its party landing around it */
function burst(key: CharacterKey, party: CharacterKey[], attacks: Attack[]) {
  const lands = ({ element, by = party[0], path }: Attack) => ({
    characterKey: by,
    path: path ?? ['skill', 'dmg'],
    tag: 'skill' as const,
    element,
    applies: true,
    icd: 'none' as const,
    label: `${element} hit`,
  })
  const standIn = (characterKey: CharacterKey): KitModel => ({
    characterKey,
    element: elementsOf([characterKey])[characterKey],
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const attack of attacks.filter((a) => a.at < 0))
          ctx.hit(0, lands(attack))
      return { frames: 1 }
    },
    onPartyAction(ctx, _state, actor, action) {
      if (characterKey !== party[0] || actor !== key) return
      if (action.kind === 'burst')
        for (const attack of attacks.filter((a) => a.at >= 0))
          ctx.hit(attack.at, lands(attack))
    },
  })
  const sim = play(
    `${party[0]} E -> ${key} Q W900f`,
    [party[0], key, ...party.slice(1)],
    {
      kits: {
        ...kitModels,
        ...Object.fromEntries(party.map((k) => [k, standIn(k)])),
      },
    }
  )
  const start = sim.actions.find((a) => a.text === 'Q')!.start
  return { sim, start }
}

describe("Lynette's Bogglecat Box", () => {
  /** Its Vivid Shots: their element, and how long after her Burst the first lands */
  const shots = (attacks: Attack[]) => {
    const { sim, start } = burst('Lynette', ['Fischl', 'Beidou'], attacks)
    const hits = hitsOf(sim, 'Lynette', 'burst.shotDmg')
    return hits.length && [hits[0].element, hits[0].t - start]
  }
  /** From the box taking its element to the first shot's hit */
  const FIRST = 134 + 15

  it('takes the element of the first attack that hits it', () => {
    expect(
      shots([
        { at: 20, element: 'electro' },
        { at: 21, element: 'pyro' },
      ])
    ).toEqual(['electro', 20 + FIRST])
  })

  it('is not there yet 14 frames into the Burst: her own Swirl brings it the element', () => {
    expect(shots([{ at: 5, element: 'electro' }])).toEqual([
      'electro',
      18 + 5 + FIRST,
    ])
  })

  it('finds an aura at its check every 18 frames when an attack hits only the enemy', () => {
    expect(
      shots([
        {
          at: 25,
          element: 'electro',
          path: ['burst', 'lightningDmg'],
          by: 'Beidou',
        },
      ])
    ).toEqual(['electro', 14 + 18 + FIRST])
  })

  it('stays Anemo with nothing to take, or only Geo and Dendro', () => {
    expect(
      shots([
        { at: 20, element: 'geo' },
        { at: 40, element: 'dendro' },
      ])
    ).toBe(0)
  })
})

describe("the Dendro Traveler's Lea Lotus Lamp", () => {
  const lamp = (attacks: Attack[], party: CharacterKey[] = ['Xingqiu']) =>
    burst('TravelerDendro', party, attacks)
  const explosions = ({ sim, start }: ReturnType<typeof lamp>) =>
    hitsOf(sim, 'TravelerDendro', 'burst.explosionDmg').map((h) => h.t - start)

  it('blooms with Hydro: a Dendro Core of whoever hit it', () => {
    const { sim, start } = lamp([{ at: 60, element: 'hydro' }])
    expect(
      sim.hits
        .filter((h) => h.path.join('.') === '_reaction.bloom')
        .map((h) => [h.characterKey, h.t - start])
    ).toContainEqual(['Xingqiu', 60])
  })

  it('explodes a second after Pyro, or after a Swirl spreads it', () => {
    expect(
      explosions(lamp([{ at: 60, element: 'pyro' }], ['Bennett']))
    ).toEqual([120])
    expect(
      explosions(
        lamp(
          [
            // (the enemy's own aura, from an attack that doesn't reach the Lamp)
            { at: 60, element: 'pyro', path: ['skill', 'dmg'], by: 'HuTao' },
            { at: 70, element: 'anemo', by: 'Sucrose' },
          ],
          ['Sucrose', 'HuTao']
        )
      )
    ).toEqual([70 + 5 + 60])
  })
})
