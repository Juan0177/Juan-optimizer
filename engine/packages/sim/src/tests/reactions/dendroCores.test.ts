/**
 * Dendro Cores as gcsim's gadgets: the attacks that reach them, who owns their Hyperbloom or
 * Burgeon, and when that reaction happens (as the core is hit, its damage later). And the aura that
 * starts a Burning.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { AuraTrace } from '../../reactionTables'
import type { KitModel, SimHit } from '../../types'
import { elementsOf, play } from '../kit'

interface Attack {
  t: number
  by: CharacterKey
  element: SimHit['element']
  path?: string[]
  durability?: number
}

/** The first member's Skill lands every attack, each with 1U of its element unless given */
function cast(members: CharacterKey[], attacks: Attack[]) {
  const auras: AuraTrace[] = []
  const probe = (characterKey: CharacterKey): KitModel => ({
    characterKey,
    element: elementsOf([characterKey])[characterKey],
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const { t, by, element, durability = 25, path } of attacks)
          ctx.hit(t, {
            characterKey: by,
            path: path ?? ['skill', 'dmg'],
            tag: 'skill',
            element,
            applies: true,
            durability,
            icd: 'none',
            label: `${element} hit`,
          })
      return { frames: 1 }
    },
  })
  const seconds = Math.ceil(Math.max(...attacks.map((a) => a.t)) / 60) + 3
  const sim = play(`${members[0]} E W${seconds}`, members, {
    kits: Object.fromEntries(members.map((k) => [k, probe(k)])),
    auraTrace: (entry) => auras.push(entry),
  })
  const at = (kind: string, reaction: string) =>
    sim.hits
      .filter((h) => h.path[0] === kind && h.path[1] === reaction)
      .map((h) => [h.t, h.characterKey])
  return {
    sim,
    auras,
    /** When the reaction happens, and whose it is */
    reactions: (reaction: string) => at('_reaction', reaction),
    damage: (reaction: string) => at('reaction', reaction),
  }
}

/** `count` Dendro Cores, on the field from frame 35 on, one every 10 frames; no aura is left */
const cores = (count: number): Attack[] =>
  Array.from({ length: count }, (_, i): Attack[] => [
    { t: 10 * i, by: 'Nahida', element: 'dendro' },
    { t: 10 * i + 5, by: 'Xingqiu', element: 'hydro', durability: 50 },
  ]).flat()

describe('which attacks reach the cores', () => {
  const hyperblooms = (by: CharacterKey, path: string[]) =>
    cast(
      ['Nahida', 'Xingqiu', by],
      [...cores(5), { t: 100, by, element: 'electro', path }]
    ).reactions('hyperbloom').length

  it('an attack around the enemy bursts all of them', () => {
    expect(hyperblooms('Fischl', ['skill', 'summonDmg'])).toBe(5)
  })
  it('Oz’s shots only one in their way, Beidou’s lightning none', () => {
    expect(hyperblooms('Fischl', ['skill', 'ozDmg'])).toBe(1)
    expect(hyperblooms('Beidou', ['burst', 'lightningDmg'])).toBe(0)
  })
  it('a narrow attack bursts its share of the cores, however often it hits each', () => {
    // 17 cores one after the other, each hit three times by Oz (12%), then by an attack that
    // bursts what is left (and Pyro that uses up the enemy's Electro)
    const all = cast(
      ['Nahida', 'Xingqiu', 'Fischl'],
      Array.from({ length: 17 }, (_, i): Attack[] => {
        const at = (t: number, node: string): Attack => ({
          t: 200 * i + t,
          by: 'Fischl',
          element: 'electro',
          path: ['skill', node],
        })
        return [
          ...cores(1).map((a) => ({ ...a, t: a.t + 200 * i })),
          at(60, 'ozDmg'),
          at(80, 'ozDmg'),
          at(100, 'ozDmg'),
          at(150, 'summonDmg'),
          { ...at(160, 'dmg'), element: 'pyro', durability: 50 },
        ]
      }).flat()
    ).reactions('hyperbloom') as [number, string][]
    expect(all).toHaveLength(17)
    expect(all.filter(([t]) => t % 200 <= 100)).toHaveLength(2)
  })
  it('small circles on the enemy also reach cores that attacks from the front miss', () => {
    // 17 cores, each hit by these of Fischl's attacks (and Pyro that uses up the enemy's Electro)
    const bursts = (...paths: string[][]) =>
      cast(
        ['Nahida', 'Xingqiu', 'Fischl'],
        Array.from({ length: 17 }, (_, i): Attack[] => [
          ...cores(1).map((a) => ({ ...a, t: a.t + 200 * i })),
          ...paths.map(
            (path, j): Attack => ({
              t: 200 * i + 60 + 20 * j,
              by: 'Fischl',
              element: 'electro',
              path,
            })
          ),
          {
            t: 200 * i + 160,
            by: 'Beidou',
            element: 'pyro',
            durability: 50,
            path: ['burst', 'lightningDmg'],
          },
        ]).flat()
      ).reactions('hyperbloom').length
    const ravens = ['constellation6', 'dmg']
    const retribution = ['passive2', 'dmg']
    const oz = ['skill', 'ozDmg']
    expect(bursts(ravens)).toBe(5)
    expect(bursts(retribution)).toBe(9)
    expect(bursts(ravens, oz)).toBe(5)
    expect(bursts(ravens, retribution)).toBeGreaterThan(9)
  })
})

it('the reaction happens as the core is hit, a Hyperbloom’s damage 1 s later, two hits at most', () => {
  const { reactions, damage } = cast(
    ['Nahida', 'Xingqiu', 'KukiShinobu'],
    [...cores(4), { t: 100, by: 'KukiShinobu', element: 'electro' }]
  )
  expect(reactions('hyperbloom')).toEqual(
    Array.from({ length: 4 }, () => [100, 'KukiShinobu'])
  )
  expect(damage('hyperbloom')).toEqual([
    [160, 'KukiShinobu'],
    [160, 'KukiShinobu'],
  ])
})

describe('a Swirl bursts the cores, for the Anemo character', () => {
  // (the Electro and Pyro that is swirled comes from attacks that reach no core)
  it('Electro: Hyperbloom', () => {
    const { reactions, damage } = cast(
      ['Nahida', 'Xingqiu', 'Beidou', 'Sucrose'],
      [
        ...cores(1),
        {
          t: 100,
          by: 'Beidou',
          element: 'electro',
          path: ['burst', 'lightningDmg'],
        },
        { t: 110, by: 'Sucrose', element: 'anemo' },
      ]
    )
    expect(reactions('hyperbloom')).toEqual([[115, 'Sucrose']])
    expect(damage('hyperbloom')).toEqual([[175, 'Sucrose']])
  })
  it('Pyro: Burgeon', () => {
    const { reactions, damage } = cast(
      ['Nahida', 'Xingqiu', 'HuTao', 'Sucrose'],
      [
        ...cores(1),
        { t: 100, by: 'HuTao', element: 'pyro' },
        { t: 110, by: 'Sucrose', element: 'anemo' },
      ]
    )
    expect(reactions('burgeon')).toEqual([[115, 'Sucrose']])
    expect(damage('burgeon')).toEqual([[116, 'Sucrose']])
  })
})

it('Dendro Resonance: +20 EM for 6 s from a Hyperbloom or a Burgeon', () => {
  const windows = (by: CharacterKey, element: SimHit['element']) =>
    cast(
      ['Nahida', 'Collei', 'Xingqiu', by],
      [...cores(1), { t: 100, by, element, path: ['burst', 'dmg'] }]
    )
      .sim.buffWindows.filter(
        (w) => w.path[1] === 'SprawlingCanopy3ele' && w.end > w.start
      )
      .map((w) => [w.start, w.end])
  expect(windows('KukiShinobu', 'electro')).toEqual([[100, 460]])
  expect(windows('Thoma', 'pyro')).toEqual([[100, 460]])
})

describe('Burning keeps the element that starts it on the enemy', () => {
  const auraAfter = (first: Attack, second: Attack) =>
    cast(['Nahida', 'HuTao'], [first, second]).auras[1].after
  const dendro = (t: number): Attack => ({ t, by: 'Nahida', element: 'dendro' })
  const pyro = (t: number): Attack => ({ t, by: 'HuTao', element: 'pyro' })
  it('Pyro on Dendro', () => {
    expect(auraAfter(dendro(0), pyro(10))).toMatchObject({
      pyro: 20,
      burning: 50,
    })
  })
  it('Dendro on Pyro', () => {
    expect(auraAfter(pyro(0), dendro(10))).toMatchObject({
      dendro: 20,
      burning: 50,
    })
  })
})
