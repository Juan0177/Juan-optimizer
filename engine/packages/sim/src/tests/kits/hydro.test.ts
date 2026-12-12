/**
 * Hydro characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'
import { type Cons, play } from '../kit'

describe('Columbina (gcsim frames and Gravity)', () => {
  const members: CharacterKey[] = ['Columbina', 'Flins']
  /** A teammate whose hits are Lunar-Charged reactions every 30 frames from frame 100 */
  const lunar: KitModel = {
    characterKey: 'Flins',
    element: 'electro',
    source: 'test',
    act(ctx) {
      for (let t = 100; t < 900; t += 30)
        ctx.hit(t, {
          path: ['_reaction', 'lunarCharged'],
          tag: 'other',
          element: 'electro',
          label: 'Lunar reaction',
        })
      return { frames: 1 }
    },
  }
  const run = (text: string, constellation = 0) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Columbina: 'hydro', Flins: 'electro' },
      constellations: { Columbina: constellation },
      repeats: 1,
      keep: 'all',
      kits: { Columbina: kitModels.Columbina, Flins: lunar },
    })

  it('adds the 2-frame windup to an N1 that restarts the string', () => {
    const sim = run('Columbina N3 N1 W1')
    expect(sim.hits.filter((h) => h.tag === 'normal').map((h) => h.t)).toEqual([
      23, 44, 85, 143,
    ])
  })

  it('accrues Gravity in 3-frame calls: 60 after 120 calls from the first Lunar event', () => {
    const sim = run('Columbina E -> Flins E W15')
    const first =
      sim.actions.find((a) => a.characterKey === 'Flins')!.start + 100
    const ticks = sim.hits
      .filter((h) => h.label.startsWith('Gravity Interference'))
      .map((h) => h.t)
    // the reaction names the type before its call (gcsim's hook): 0.5 per call, the 120th
    // reaches 60; the Lunar-Charged hit lands 43 frames after the tick
    expect(ticks[0]).toBe(first + 119 * 3 + 43)
  })
})

describe('Tartaglia', () => {
  function playOnce(text: string, members: CharacterKey[]) {
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: Object.fromEntries(members.map((m) => [m, 0])),
      repeats: 1,
      keep: 'all',
    })
  }

  const startOf = (
    sim: ReturnType<typeof simulateRotation>,
    text: string,
    n = 0
  ) => sim.actions.filter((a) => a.text === text)[n].start

  describe('Tartaglia kit', () => {
    it('casts his walking Skill after a walk (WK), his standing one after a wait', () => {
      const walk = playOnce('Tartaglia WK E N1 W1', ['Tartaglia'])
      const wait = playOnce('Tartaglia W1f E N1 W1', ['Tartaglia'])
      const tide = (sim: ReturnType<typeof simulateRotation>) =>
        sim.hits.find((h) => h.label === 'Foul Legacy: Raging Tide')!.t -
        startOf(sim, 'E')
      // gcsim skillRangedWalkFrames: the hit at 3, a normal attack at 5 (16 and 19 standing)
      expect([tide(walk), startOf(walk, 'N1') - startOf(walk, 'E')]).toEqual([
        3, 5,
      ])
      expect([tide(wait), startOf(wait, 'N1') - startOf(wait, 'E')]).toEqual([
        16, 19,
      ])
    })
    it('leaves the Melee Stance with the walking frames after a walk', () => {
      const sim = playOnce('Tartaglia E N1 WK E N1 W1', ['Tartaglia'])
      expect(startOf(sim, 'N1', 1) - startOf(sim, 'E', 1)).toBe(5)
    })
  })

  describe("Bennett's Inspiration Field", () => {
    it("gives Kazuha's Skill Pyro to absorb from the player while the enemy has only Hydro", () => {
      const sim = playOnce('Tartaglia E -> Bennett Q -> Kazuha E P', [
        'Tartaglia',
        'Bennett',
        'KaedeharaKazuha',
      ])
      expect(
        sim.hits.find((h) => h.label === 'Soumon Swordsmanship (A1)')?.element
      ).toBe('pyro')
    })
  })
})

describe('Vodyanitsa constellations', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const stateOf = (
    h: { states?: { path: string[]; value: string }[] },
    name: string
  ) => h.states?.find((s) => s.path[1] === name)?.value

  it('plays a held Skill as the ordinary cast in combat', () => {
    const sim = run('Vodyanitsa hE W2', ['Vodyanitsa'])
    expect(sim.warnings).toEqual([])
    expect(sim.hits.some((h) => h.path.join('.') === 'skill.skillDmg')).toBe(
      true
    )
  })

  it('C2 extends Song of Ages Past by 9 s and Horn attacks grant Two Voices', () => {
    const horns = (cons: number) =>
      run('Vodyanitsa E W27', ['Vodyanitsa', 'Bennett'], {
        Vodyanitsa: cons,
      }).hits.filter((h) => h.path.join('.') === 'skill.hornDmg')
    expect(horns(0)).toHaveLength(5)
    expect(horns(2)).toHaveLength(8)
    const sim = run(
      'Vodyanitsa E W5 -> Bennett N4 W2',
      ['Vodyanitsa', 'Bennett'],
      {
        Vodyanitsa: 2,
      }
    )
    const attacks = rotationAttacks(sim)
    const bennett = attacks.Bennett!.filter((a) => a.path[0] === 'normal')
    expect(bennett.every((a) => stateOf(a, 'c2State') === 'voice')).toBe(true)
  })

  it('C1 heals grant the party ATK and C4 stacks Max HP', () => {
    const sim = run('Vodyanitsa E W10', ['Vodyanitsa', 'Bennett'], {
      Vodyanitsa: 4,
    })
    expect(
      sim.buffWindows.filter((w) => w.path.join('.') === 'Vodyanitsa.c1Heal')
        .length
    ).toBeGreaterThan(3)
    expect(
      sim.buffWindows.some(
        (w) => w.path.join('.') === 'Vodyanitsa.c4State' && w.value === 'above3'
      )
    ).toBe(true)
  })
})

describe('Xingqiu', () => {
  const run = (text: string, target?: { radius: number; distance: number }) =>
    simulateRotation({
      rotation: parseRotation(text, [
        { characterKey: 'Xingqiu', name: 'Xingqiu' },
      ]),
      members: ['Xingqiu'],
      elements: { Xingqiu: 'hydro' },
      constellations: { Xingqiu: 6 },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
      target,
    })
  const orbitals = (sim: ReturnType<typeof run>) =>
    sim.hits.filter((h) => h.path[1] === 'xingqiuOrbital')

  it('starts Hydro orbitals from Raincutter even without casting the skill', () => {
    const hits = orbitals(run('Xingqiu Q W20'))
    // (gcsim applyOrbital(dur, burstHitmark = 18): the first tick 1 frame after, as its frame matrix)
    expect(hits.map((h) => h.t)).toEqual([
      19, 154, 289, 424, 559, 694, 829, 964,
    ])
    expect(hits.every((h) => h.applies && h.path[0] === '_marker')).toBe(true)
  })

  it('extends the existing orbital chain on burst without restarting its interval', () => {
    const sim = run('Xingqiu E Q W20')
    expect(sim.actions[1].start).toBe(77)
    expect(sim.hits.filter((h) => h.tag === 'skill').map((h) => h.t)).toEqual([
      12, 36,
    ])
    expect(orbitals(sim).map((h) => h.t)).toEqual([
      54, 189, 324, 459, 594, 729, 864, 999, 1134,
    ])
  })

  it('does not apply contact Hydro when the target is outside orbital reach', () => {
    expect(
      orbitals(run('Xingqiu Q W20', { radius: 1, distance: 10 }))
    ).toHaveLength(0)
  })
})

describe('Yelan', () => {
  it('C2: the extra arrow lands 17 frames after its wave starts, 3 before the first throw (kqmsim c2Hitmark)', () => {
    const sim = play('Yelan Q N4 N4 N4', ['Yelan'], { cons: 2 })
    const throws = sim.hits
      .filter((h) => h.label === 'Exquisite Throw')
      .map((h) => h.t)
    const arrows = sim.hits
      .filter((h) => h.label === 'Exquisite Throw (C2)')
      .map((h) => h.t)
    expect(arrows).toEqual([116, 236, 356, 476])
    expect(throws).toEqual(expect.arrayContaining([119, 239, 359]))
  })

  it('C4: an E never counts its own mark: the first none, the second one (kqmsim fixes its HP at the cast)', () => {
    const sim = play('Yelan E E', ['Yelan'], { cons: 4 })
    expect(
      rotationAttacks(sim)
        .Yelan!.filter((a) => a.path.join('.') === 'skill.dmg')
        .map(
          (a) =>
            a.states?.find((s) => s.path.join('.') === 'Yelan.c4Stacks')
              ?.value ?? ''
        )
    ).toEqual(['', '1'])
  })
})
