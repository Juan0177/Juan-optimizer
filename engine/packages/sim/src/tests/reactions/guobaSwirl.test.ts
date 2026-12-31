/**
 * Swirls on Guoba: 10 frames before each of its flames it has Pyro on itself for half a second, which
 * Sucrose's Skill and Faruzan's Pressurized Collapse Swirl onto the enemy (gcsim's guoba.go).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { rotationAttacks } from '../../rotationAttacks'
import type { KitModel, SimHit } from '../../types'
import { elementsOf, hitsOf, type PlayOptions, play } from '../kit'

/** From Xiangling's Skill, a member's next one starts this long after a wait of 0 frames */
const NEXT = 26
/** Sucrose's Skill hits this long after its start */
const SUCROSE_HIT = 42

/** Xiangling's Skill, then Sucrose's landing `at` frames after it */
const sucroseAt = (
  at: number,
  others: CharacterKey[] = [],
  options: PlayOptions = {},
  after = 'W900f'
) => {
  const sim = play(
    `Xiangling E W${at - NEXT - SUCROSE_HIT}f -> Sucrose E ${after}`,
    ['Xiangling', 'Sucrose', ...others],
    options
  )
  const [hit] = hitsOf(sim, 'Sucrose', 'skill.press')
  expect(hit.t - sim.actions[0].start).toBe(at)
  return sim
}
const swirls = (sim: ReturnType<typeof play>, by: CharacterKey = 'Sucrose') =>
  hitsOf(sim, by, 'reaction.pyroSwirl')
const windowsOf = (sim: ReturnType<typeof play>, ...path: string[]) =>
  sim.buffWindows
    .filter((w) => w.path.join('.') === path.join('.') && w.value)
    .filter((w) => w.end > w.start)

describe('Sucrose’s Skill on Guoba', () => {
  it.each([
    116, 125,
  ])('Swirls its Pyro onto the enemy 5 frames later: %i', (at) => {
    const sim = sucroseAt(at)
    // (no Pyro on the enemy yet: the flame comes at 126)
    expect(swirls(sim).map((h) => h.t - sim.actions[0].start)).toEqual([at + 5])
    expect(swirls(sim)[0]).toMatchObject({
      element: 'pyro',
      applies: true,
      durability: 48.75,
    })
  })

  it.each([115, 148, 200, 215])('not while it has none: %i', (at) => {
    const sim = sucroseAt(at)
    const start = sim.actions[0].start
    // (only the Swirl of the flame's Pyro on the enemy, 1 frame after her hit)
    expect(swirls(sim).map((h) => h.t - start)).toEqual(
      at < 126 ? [] : [at + 1]
    )
  })

  it.each([
    147, 216, 247, 316, 347, 416, 447,
  ])('beside the Swirl of the Pyro on the enemy: %i', (at) => {
    const sim = sucroseAt(at)
    const start = sim.actions[0].start
    expect(swirls(sim).map((h) => h.t - start)).toEqual([at + 1, at + 5])
  })

  it('not after Guoba’s last flame, nor without Xiangling’s Skill', () => {
    expect(swirls(sucroseAt(516))).toHaveLength(1)
    const sim = play('Xiangling N1 W90f -> Sucrose E W900f', [
      'Xiangling',
      'Sucrose',
    ])
    expect(swirls(sim)).toEqual([])
  })

  it('not by her other attacks, nor by the others’ Anemo Skills', () => {
    const burst = play('Xiangling E -> Sucrose Q N4 N4 N4 W300f', [
      'Xiangling',
      'Sucrose',
    ])
    const marks = burst.hits.filter((h) => h.onGadget)
    expect(marks).toEqual([])
    const kazuha = play('Xiangling E W40f -> KaedeharaKazuha E W300f', [
      'Xiangling',
      'KaedeharaKazuha',
    ])
    expect(kazuha.hits.filter((h) => h.onGadget)).toEqual([])
  })

  it('Vaporizes on the enemy’s Hydro', () => {
    const sim = sucroseAt(120, [], { innateAura: 'hydro' })
    const spread = swirls(sim).find((h) => h.t === sim.actions[0].start + 125)
    expect(spread?.reaction).toBe('vaporize')
    const attacks = rotationAttacks(sim)
    expect(
      attacks.Sucrose?.filter((a) => a.path.join('.') === 'reaction.pyroSwirl')
    ).toMatchObject([{ hits: 1, reaction: 'vaporize' }])
  })

  it('leaves Pyro on the enemy: Sucrose’s next Anemo Swirls it', () => {
    const sim = sucroseAt(116, [], {}, 'N1 W60f')
    expect(
      sim.hits.some((h) => h.path.join('.') === '_reaction.pyroSwirl')
    ).toBe(true)
    const marks = hitsOf(sim, 'Sucrose', '_reaction.pyroSwirl')
    expect(marks.map((h) => !!h.onGadget)).toEqual([true, false])
  })
})

describe('what a Swirl on Guoba sets off', () => {
  const gear = (set: string): PlayOptions => ({
    gear: { Sucrose: { sets: { [set]: 4 } } },
  })

  it('the enemy’s Pyro RES by Viridescent Venerer, from after the DMG it spreads', () => {
    const sim = sucroseAt(116, [], gear('ViridescentVenerer'))
    const [hit] = swirls(sim)
    const [shred] = windowsOf(sim, 'ViridescentVenerer', 'swirlpyro')
    expect(shred.start).toBe(hit.t + 1)
    expect(shred.end - shred.start).toBeGreaterThanOrEqual(600)
  })

  it('not while she is off the field', () => {
    const sim = play(
      'Xiangling E W20f -> Sucrose E -> Bennett W300f',
      ['Xiangling', 'Sucrose', 'Bennett'],
      {
        ...gear('ViridescentVenerer'),
        kits: { ...kitModels, Sucrose: quickSucrose },
      }
    )
    expect(swirls(sim).map((h) => h.onField)).toEqual(['Bennett', 'Bennett'])
    expect(windowsOf(sim, 'ViridescentVenerer', 'swirlpyro')).toEqual([])
  })

  it('Instructor and Gilded Dreams, at the reaction', () => {
    for (const [set, cond] of [
      ['Instructor', 'set4'],
      ['GildedDreams', 'passive'],
    ]) {
      const sim = sucroseAt(116, [], gear(set))
      expect(
        windowsOf(sim, set, cond).map((w) => w.start - sim.actions[0].start)
      ).toEqual([116])
    }
  })

  it('not what needs the enemy: Sucrose’s first passive, Cinder City, Varka’s and Durin’s', () => {
    const sucrose = sucroseAt(116)
    expect(windowsOf(sucrose, 'Sucrose', 'swirlpyro')).toEqual([])
    const city = sucroseAt(116, [], gear('ScrollOfTheHeroOfCinderCity'))
    expect(
      city.buffWindows.filter(
        (w) =>
          w.path[0] === 'ScrollOfTheHeroOfCinderCity' &&
          w.value &&
          w.end > w.start
      )
    ).toEqual([])
    const varka = sucroseAt(116, ['Varka'])
    expect(windowsOf(varka, 'Varka', 'a4Stacks')).toEqual([])
  })

  it('her first passive with the Swirl of the enemy’s Pyro in the same hit', () => {
    const sim = sucroseAt(216)
    expect(
      windowsOf(sim, 'Sucrose', 'swirlpyro').map(
        (w) => w.start - sim.actions[0].start
      )
    ).toEqual([216])
  })
})

/** Sucrose, her Skill landing once she has left the field */
const quickSucrose: KitModel = {
  characterKey: 'Sucrose',
  element: elementsOf(['Sucrose'])['Sucrose'],
  source: 'test',
  act(ctx, _state, action) {
    if (action.kind === 'skill')
      ctx.hit(80, {
        path: ['skill', 'press'],
        tag: 'skill',
        element: 'anemo',
        applies: true,
        label: 'Skill',
      })
    return { frames: 45, framesInto: { swap: 44 } }
  },
}

describe('Faruzan’s Pressurized Collapse on Guoba', () => {
  /** Faruzan, her attacks landing at these frames of her Skill */
  const faruzan = (attacks: [number, Partial<SimHit>][]): KitModel => ({
    characterKey: 'Faruzan',
    element: elementsOf(['Faruzan'])['Faruzan'],
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const [at, hit] of attacks)
          ctx.hit(at, {
            path: ['skill', 'vortexDmg'],
            tag: 'skill',
            element: 'anemo',
            applies: true,
            label: 'Vortex',
            ...hit,
          })
      return { frames: 30 }
    },
  })
  const run = (attacks: [number, Partial<SimHit>][]) => {
    const sim = play(
      'Xiangling E W64f -> Faruzan E W900f',
      ['Xiangling', 'Faruzan'],
      { kits: { ...kitModels, Faruzan: faruzan(attacks) } }
    )
    const start = sim.actions[0].start
    expect(sim.actions[1].start - start).toBe(90)
    return {
      marks: hitsOf(sim, 'Faruzan', '_reaction.pyroSwirl')
        .filter((h) => h.onGadget)
        .map((h) => h.t - start),
      swirls: swirls(sim, 'Faruzan').map((h) => h.t - start),
    }
  }

  it('Swirls its Pyro, her Skill’s own hit does not', () => {
    expect(run([[30, {}]])).toEqual({ marks: [120], swirls: [125] })
    expect(run([[30, { path: ['skill', 'skillDmg'] }]])).toEqual({
      marks: [],
      swirls: [],
    })
  })

  it('twice within 0.1 s: two reactions, one DMG', () => {
    expect(
      run([
        [27, {}],
        [30, {}],
      ])
    ).toEqual({ marks: [117, 120], swirls: [122] })
  })

  it.each([
    [70, [223]],
    [30, []],
  ])('with her own kit, the Collapse of a Hurricane Arrow: after a wait of %i', (wait, marks) => {
    // (Skill 35 frames, the arrow lands at 59 and its vortex 33 later)
    const sim = play(`Xiangling E W${wait}f -> Faruzan E CA W900f`, [
      'Xiangling',
      'Faruzan',
    ])
    const start = sim.actions[0].start
    const [vortex] = hitsOf(sim, 'Faruzan', 'skill.vortexDmg')
    expect(vortex.t - start).toBe(NEXT + wait + 35 + 59 + 33)
    expect(
      hitsOf(sim, 'Faruzan', '_reaction.pyroSwirl')
        .filter((h) => h.onGadget)
        .map((h) => h.t - start)
    ).toEqual(marks)
  })
})
