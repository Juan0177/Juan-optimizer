/**
 * What characters do as the party reacts, from reaction events fed to them one by one: who counts,
 * at which moment, how often.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { KitModel, SimHit } from '../../types'
import { type Cons, elementsOf, play } from '../kit'

interface Reaction {
  at: number
  reaction: string
  by?: CharacterKey
  /** Its damage rather than the reaction itself */
  damage?: true
  element?: SimHit['element']
}

/** `feeder`'s Skill lets the reactions happen, at frames from its start; no other ones do */
function feed(
  text: string,
  members: CharacterKey[],
  feeder: CharacterKey,
  reactions: Reaction[],
  cons: Cons = {}
) {
  const standIn: KitModel = {
    characterKey: feeder,
    element: elementsOf([feeder])[feeder],
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const { at, by = feeder, damage, element, reaction } of reactions)
          ctx.hit(at, {
            characterKey: by,
            path: [damage ? 'reaction' : '_reaction', reaction],
            tag: 'other',
            element: element ?? 'physical',
            label: reaction,
          })
      return { frames: 1 }
    },
  }
  const sim = play(text, members, {
    cons,
    kits: { ...kitModels, [feeder]: standIn },
    reactions: { onHit() {} },
  })
  const start = sim.actions.find((a) => a.characterKey === feeder)!.start
  return {
    sim,
    /** When hits at `path` land, from the feeder's Skill */
    at: (path: string) =>
      sim.hits
        .filter((h) => h.path.join('.') === path)
        .map((h) => h.t - start)
        .filter((t) => t >= 0),
  }
}

describe('a Hyperbloom counts as its core is hit, not with its damage a second later', () => {
  const hyperbloom: Reaction[] = [
    { at: 30, reaction: 'hyperbloom' },
    { at: 90, reaction: 'hyperbloom', damage: true, element: 'dendro' },
  ]
  it("Fischl's A4", () => {
    const { at } = feed(
      'Fischl E -> KukiShinobu E W3',
      ['Fischl', 'KukiShinobu'],
      'KukiShinobu',
      hyperbloom
    )
    expect(at('passive2.dmg')).toEqual([34])
  })
  it("Clorinde's A1: one stack each", () => {
    const { sim } = feed(
      'KukiShinobu E W3',
      ['KukiShinobu', 'Clorinde'],
      'KukiShinobu',
      hyperbloom
    )
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Clorinde.a1Reactions' && w.value)
        .map((w) => [w.start, w.value])
    ).toEqual([[30, '1']])
  })
})

describe("Alyosha's C1: 15 Energy", () => {
  const energy = (reactions: Reaction[], cons = 1) =>
    feed('Fischl E W30', ['Fischl', 'Alyosha'], 'Fischl', reactions, {
      Alyosha: cons,
    }).at('_marker.flatEnergy.15')

  it('from the party’s Electro-related reactions, once every 18 s', () => {
    expect(
      energy([
        { at: 10, reaction: 'superconduct' },
        { at: 900, reaction: 'overloaded' },
        { at: 1090, reaction: 'hyperbloom' },
      ])
    ).toEqual([10, 1090])
    expect(
      energy([{ at: 10, reaction: 'crystallize', element: 'electro' }])
    ).toEqual([10])
  })
  it('not from others, nor before C1', () => {
    expect(
      energy([
        { at: 10, reaction: 'spread' },
        { at: 20, reaction: 'crystallize', element: 'hydro' },
        { at: 30, reaction: 'melt' },
      ])
    ).toEqual([])
    expect(energy([{ at: 10, reaction: 'superconduct' }], 0)).toEqual([])
  })
})

describe("Collei's A4: a member in the Zone makes it last a second longer", () => {
  /** Hits of the Zone, with a Bloom by Xingqiu so many frames after he leaves it */
  const leaps = (bloomAt?: number) =>
    feed(
      'Collei Q -> Xingqiu W1 -> Barbara E W12',
      ['Collei', 'Xingqiu', 'Barbara'],
      'Barbara',
      bloomAt === undefined
        ? []
        : [{ at: bloomAt, reaction: 'bloom', by: 'Xingqiu' }]
    ).sim.hits.filter((h) => h.path.join('.') === 'burst.leapDmg').length

  it('also when they left it within the last second', () => {
    const base = leaps()
    expect(leaps(10)).toBeGreaterThan(base)
    expect(leaps(120)).toBe(base)
  })
})

describe("Kaveh's A1: Dendro Cores bursting beside him heal him", () => {
  const heals = (text: string, reactions: Reaction[]) =>
    feed(text, ['Nilou', 'Kaveh'], 'Nilou', reactions).at('_heal.passive1.heal')
  const burst = (at: number, reaction = 'bloom'): Reaction => ({
    at,
    reaction,
    damage: true,
    element: 'dendro',
  })

  it('on the field, once every 0.5 s, from Bloom and Burgeon', () => {
    const text = 'Nilou E -> Kaveh W5'
    expect(
      heals(text, [burst(100), burst(110), burst(131), burst(200, 'burgeon')])
    ).toEqual([100, 131, 200])
    expect(heals(text, [burst(100, 'hyperbloom')])).toEqual([])
  })
  it('not off the field', () => {
    expect(heals('Nilou E W5', [burst(100)])).toEqual([])
  })
})
