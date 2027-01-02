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
import { DEFAULT_SWAP_FRAMES } from '../../timing'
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

  const charged = (sim: ReturnType<typeof run>, label: string) => {
    const starts = sim.actions
      .filter((a) => a.characterKey === 'Columbina')
      .map((a) => a.start)
    const hits = sim.hits.filter((h) => h.label === label).map((h) => h.t)
    return { starts, hits }
  }
  it('counts the windup of her Charged Attack once, in its hit and its cancels (frame count)', () => {
    const { starts, hits } = charged(
      run('Columbina CA CA CA N1 CA W1'),
      'Charged Attack'
    )
    // standing, twice after another one, after a Normal Attack
    expect(hits.map((t, i) => t - starts[[0, 1, 2, 4][i]])).toEqual([
      57, 45, 45, 41,
    ])
    expect(starts.slice(1, 4).map((t, i) => t - starts[i])).toEqual([
      101, 89, 82,
    ])
  })
  it('plays her Moondew Cleanses 83 frames apart (frame count’s video)', () => {
    const sim = simulateRotation({
      rotation: parseRotation(
        'Lauma E Q -> Nahida E N2 -> Columbina E W5 CA CA N1 W1',
        (['Lauma', 'Nahida', 'Columbina'] as const).map((characterKey) => ({
          characterKey,
          name: characterKey,
        }))
      ),
      members: ['Lauma', 'Nahida', 'Columbina'],
      elements: { Lauma: 'dendro', Nahida: 'dendro', Columbina: 'hydro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
    const start = sim.actions.find(
      (a) => a.characterKey === 'Columbina' && a.text === 'CA'
    )!.start
    const { hits } = charged(sim, 'Moondew Cleanse (Lunar-Bloom)')
    expect(hits.map((t) => t - start)).toEqual([67, 75, 90, 150, 158, 173])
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
      const walk = playOnce('Tartaglia WK4f E N1 W1', ['Tartaglia'])
      const step = playOnce('Tartaglia WK E N1 W1', ['Tartaglia'])
      const wait = playOnce('Tartaglia W1f E N1 W1', ['Tartaglia'])
      const tide = (sim: ReturnType<typeof simulateRotation>) =>
        sim.hits.find((h) => h.label === 'Foul Legacy: Raging Tide')!.t -
        startOf(sim, 'E')
      // gcsim skillRangedWalkFrames: the hit at 3, a normal attack at 5 (16 and 19 standing)
      expect([tide(walk), startOf(walk, 'N1') - startOf(walk, 'E')]).toEqual([
        3, 5,
      ])
      // (his walk takes 4 frames at least before it: 3 more after a 1-frame one)
      expect([tide(step), startOf(step, 'N1') - startOf(step, 'E')]).toEqual([
        6, 8,
      ])
      expect([tide(wait), startOf(wait, 'N1') - startOf(wait, 'E')]).toEqual([
        16, 19,
      ])
    })
    it('leaves the Melee Stance with the walking frames after a walk', () => {
      const sim = playOnce('Tartaglia E N1 WK4f E N1 W1', ['Tartaglia'])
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

describe('Vodyanitsa frames (gcsim normals, charged attack and Burst)', () => {
  const hitTimes = (text: string, path: string) =>
    play(text, ['Vodyanitsa', 'Bennett'])
      .hits.filter((h) => h.path.join('.') === path)
      .map((h) => h.t)

  it('plays the normal string with its projectile travel and the restart windup', () => {
    const n = (i: number) => `normal.${i}`
    expect(hitTimes('Vodyanitsa N4 W2', n(0))).toEqual([23])
    expect(hitTimes('Vodyanitsa N4 W2', n(1))).toEqual([43])
    expect(hitTimes('Vodyanitsa N4 W2', n(2))).toEqual([83])
    expect(hitTimes('Vodyanitsa N4 W2', n(3))).toEqual([131])
    // N4 into N1 at 67, with the 9-frame windup of an N1 out of her own attack
    expect(hitTimes('Vodyanitsa N5 W2', n(0))).toEqual([23, 186])
  })

  it('times the charged attack by the state it starts from', () => {
    expect(hitTimes('Vodyanitsa CA W2', 'charged.dmg')).toEqual([62])
    expect(hitTimes('Vodyanitsa N1 CA W2', 'charged.dmg')).toEqual([73])
    const sim = play('Vodyanitsa CA -> Bennett N1', ['Vodyanitsa', 'Bennett'])
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(
      60 + DEFAULT_SWAP_FRAMES
    )
  })

  it('lands the Burst at 95 (the dump: 0.95 of its state) and swaps at 99', () => {
    const sim = play('Vodyanitsa Q -> Bennett N1', ['Vodyanitsa', 'Bennett'])
    expect(
      sim.hits
        .filter((h) => h.path.join('.') === 'burst.skillDmg')
        .map((h) => h.t)
    ).toEqual([95])
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(
      99 + DEFAULT_SWAP_FRAMES
    )
    // an N1 out of the Burst has a 2-frame windup
    expect(hitTimes('Vodyanitsa Q N1 W2', 'normal.0')).toEqual([126])
  })

  it('takes the Skill from gcsim’s count sheet: hit, Horns, ten heals, swap', () => {
    const sim = play('Vodyanitsa E -> Bennett N1 W18', [
      'Vodyanitsa',
      'Bennett',
    ])
    const at = (path: string) =>
      sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)
    expect(at('skill.skillDmg')).toEqual([34])
    expect(at('skill.hornDmg')).toEqual([224, 400, 576, 752, 928])
    expect(at('_heal.skill.songHeal')).toEqual(
      Array.from({ length: 10 }, (_, i) => 139 + 88 * i)
    )
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(
      57 + DEFAULT_SWAP_FRAMES
    )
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

  it('C6: five arrows each Burst are Breakthrough Barbs, counted one by one', () => {
    const arrows = (text: string) =>
      play(text, ['Yelan'], { cons: 6 })
        .hits.filter((h) => /^(C6 Barb|N\d)/.test(h.label ?? ''))
        .map((h) => h.label)
    // N4 shoots two: with one left, its second is a Normal Attack
    expect(arrows('Yelan Q N1 E N4 E N1 W1')).toEqual([
      'C6 Barb (N1)',
      'C6 Barb (N1)',
      'C6 Barb (N2)',
      'C6 Barb (N3)',
      'C6 Barb (N4)',
      'N4',
      'N1',
    ])
    expect(arrows('Yelan Q N4 N1 W1')).toEqual([
      'C6 Barb (N1)',
      'C6 Barb (N2)',
      'C6 Barb (N3)',
      'C6 Barb (N4)',
      'C6 Barb (N4)',
      'N1',
    ])
    expect(arrows('Yelan Q N2 W19 Q N4 N4').slice(2, 8)).toEqual([
      'C6 Barb (N1)',
      'C6 Barb (N2)',
      'C6 Barb (N3)',
      'C6 Barb (N4)',
      'C6 Barb (N4)',
      'N1',
    ])
  })

  it('C6: an arrow shot after the 20 s is a Normal Attack', () => {
    const sim = play('Yelan Q W17.5 N4', ['Yelan'], { cons: 6 })
    const end = sim.actions[0].start + 20 * 60
    const arrows = sim.hits.filter((h) => /^(C6 Barb|N\d)/.test(h.label ?? ''))
    const barb = arrows.map((h) => h.label!.startsWith('C6'))
    // (10 frames of travel after the shot)
    expect(barb).toEqual(arrows.map((h) => h.t - 10 < end))
    expect(new Set(barb).size).toBe(2)
  })
})

describe('Yelan Enlightened (7.4 beta)', () => {
  const labels = (sim: ReturnType<typeof play>, ...of: string[]) =>
    sim.hits.filter((h) => of.includes(h.label)).map((h) => h.label)

  it('gets Breakthrough back 4 s after using it', () => {
    const sim = play('Yelan CA W1 CA W4 CA W2', ['Yelan'])
    expect(
      labels(sim, 'Breakthrough Barb', 'Fully-Charged Aimed Shot')
    ).toEqual([
      'Breakthrough Barb',
      'Fully-Charged Aimed Shot',
      'Breakthrough Barb',
    ])
  })

  it('Accord: an Exquisite Throw wave with Breakthrough fires an Exquisite Breakthrough Barb and uses it', () => {
    const sim = play('Yelan Q -> Ganyu N1 W1 N1 W2', ['Yelan', 'Ganyu'])
    const waves = sim.hits
      .filter((h) => h.label === 'Exquisite Throw')
      .map((h) => h.t)
    const barbs = sim.hits.filter(
      (h) => h.label === 'Exquisite Breakthrough Barb'
    )
    expect(waves.length).toBeGreaterThanOrEqual(6)
    // (3 frames before the wave's first hit, as C2's arrow; no ICD: game files)
    expect(barbs.map((h) => [h.t, h.weight, h.icd])).toEqual([
      [waves[0] - 3, 1, 'none'],
    ])
    expect(barbs[0].path.join('.')).toBe('lockedPassive.exquisiteBarb')
    // no Accord without a Radiant Yang character
    expect(
      labels(
        play('Yelan Q -> Xingqiu N1 W2', ['Yelan', 'Xingqiu']),
        'Exquisite Breakthrough Barb'
      )
    ).toEqual([])
  })

  it('C1: the party gets 80 EM for 15 s once Lingering Lifeline hits', () => {
    const sim = play('Yelan E W1', ['Yelan'], { cons: 1 })
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Yelan.c1Em')
        .map((w) => [w.start, w.end])
    ).toEqual([[37, 37 + 900]])
  })

  it('C2 Accord: each Exquisite Breakthrough Barb (its extra arrow too) raises A4', () => {
    const sim = play('Yelan Q -> Ganyu N1 W2', ['Yelan', 'Ganyu'], {
      cons: { Yelan: 2 },
    })
    expect(
      sim.buffWindows
        .filter(
          (w) =>
            w.path.join('.') === 'Yelan.c2A4Stacks' &&
            w.value &&
            w.end > w.start
        )
        .map((w) => w.value)
    ).toEqual(['2'])
  })
})

describe('Furina plunges (kqmsim plunge.go)', () => {
  it("plays Xianyun-assisted high and low plunges with kqmsim's frames and collision", () => {
    const sim = play(
      'Xianyun E P Q -> Furina D J HP[collision=0.5] D J LP',
      ['Xianyun', 'Furina'],
      { cons: { Furina: 0 } }
    )
    const [jump1, jump2] = sim.actions
      .filter((a) => a.characterKey === 'Furina' && a.text === 'J')
      .map((a) => a.start)
    const plunges = sim.hits.filter(
      (h) => h.characterKey === 'Furina' && h.tag === 'plunge'
    )
    // the high plunge leaves the airborne jump at 9 frames (5 for the low one: a sword)
    expect(plunges.map((h) => [h.label, h.t, h.weight ?? 1])).toEqual([
      ['Plunge Collision', jump1 + 9 + 40, 0.5],
      ['High Plunge', jump1 + 9 + 47, 1],
      ['Low Plunge', jump2 + 5 + 46, 1],
    ])
    expect(plunges.map((h) => h.path.join('.'))).toEqual([
      'plunging.dmg',
      'plunging.high',
      'plunging.low',
    ])
    expect(plunges.map((h) => [!!h.applies, !!h.blunt])).toEqual([
      [false, false],
      [true, true],
      [true, true],
    ])
    // the next dash after the high plunge: at its hitmark
    const dash2 = sim.actions.filter(
      (a) => a.characterKey === 'Furina' && a.text === 'D'
    )[1].start
    expect(dash2).toBe(jump1 + 9 + 47)
    expect(sim.notes.join(' ')).not.toContain('not modelled')
  })

  it('C6: the collision hit is Hydro with C6’s states but no trigger; the impact triggers', () => {
    const sim = play(
      'Furina E -> Xianyun E P Q -> Furina D J HP[collision] W3',
      ['Xianyun', 'Furina'],
      { cons: { Furina: 6 } }
    )
    const furina = sim.hits.filter((h) => h.characterKey === 'Furina')
    const plunges = furina.filter((h) => h.tag === 'plunge')
    expect(plunges.map((h) => [h.label, h.element])).toEqual([
      ['Plunge Collision', 'hydro'],
      ['High Plunge', 'hydro'],
    ])
    for (const h of plunges)
      expect(
        h.states?.find((x) => x.path.join('.') === 'Furina.c6')?.value
      ).toBe('on')
    // (Ousia: a trigger starts the 4% heal 1 s later; one trigger, the impact's)
    const heals = furina.filter((h) => h.label === 'Center of Attention (Heal)')
    expect(heals.length).toBeGreaterThan(0)
    expect(heals[0].t).toBe(plunges[1].t + 60)
  })
})
