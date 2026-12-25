/**
 * Cryo characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { betaKits } from '../../enlightened'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { RotationReactions } from '../../simulationTypes'
import type { KitModel, RotationCalculation, SimHit } from '../../types'
import { type Cons, hitFrames, play } from '../kit'

describe('Aloy Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it("Aloy's Freeze Bomb and both Bomblets each give a Coil stack (the game text)", () => {
    const sim = run('Aloy E N1 W1', ['Aloy'])
    const n1 = sim.hits.find((h) => h.tag === 'normal')!
    expect(state(n1, 'Aloy.coil')).toBe('coil3')
    // the 4th Coil starts Rushing Ice
    const rush = run('Aloy E N1 W20 E N1 W1', ['Aloy']).hits.filter(
      (h) => h.tag === 'normal'
    )
    expect(state(rush[rush.length - 1], 'Aloy.coil')).toBe('rush')
    expect(rush[rush.length - 1].element).toBe('cryo')
  })

  it('Aloy keeps her Coils while off the field (the party stays in combat)', () => {
    const sim = run('Aloy E W1 -> Faruzan W35 -> Aloy N1 W1', [
      'Aloy',
      'Faruzan',
    ])
    const n1 = sim.hits.find(
      (h) => h.characterKey === 'Aloy' && h.tag === 'normal'
    )!
    expect(state(n1, 'Aloy.coil')).toBe('coil3')
  })
})

describe('Chongyun', () => {
  const run = (
    text: string,
    extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
  ) => {
    const members: CharacterKey[] = extra.members ?? ['Chongyun']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Chongyun: 'cryo', Kaeya: 'cryo', Mona: 'hydro' },
      constellations: { Chongyun: 6 },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
      ...extra,
    })
  }

  it('reduces abilities cast in the field and during the recipient’s lingering infusion', () => {
    const sim = run('Chongyun E Q Q Q Q')
    expect(sim.actions.map((a) => a.start)).toEqual([0, 57, 669, 1281, 2001])
    expect(
      sim.hits
        .filter((h) => h.label === 'Layered Frost hitlag')
        .map((h) => h.animationPause)
    ).toEqual([6])
  })

  it.each([
    'Kaeya',
    'Mona',
  ] as const)('grants C2 to %s on entry while A1 attack speed is limited to melee weapons', (member) => {
    const speeds: number[] = []
    const probe: KitModel = {
      characterKey: member,
      element: member === 'Kaeya' ? 'cryo' : 'hydro',
      source: 'test',
      act(c) {
        speeds.push(c.attackSpeed)
        return { frames: 1, cooldown: { key: 'skill', frames: 100 } }
      },
    }
    const sim = run(`Chongyun E -> ${member} E E W13 E`, {
      members: ['Chongyun', member],
      kits: { Chongyun: kitModels.Chongyun, [member]: probe },
    })
    const actions = sim.actions.filter((a) => a.characterKey === member)
    expect(actions[1].start - actions[0].start).toBe(85)
    expect(speeds).toEqual(member === 'Kaeya' ? [0.08, 0.08, 0] : [0, 0, 0])
  })

  it('keeps Chongyun’s melee pauses and C1 blades on their native hit timelines', () => {
    const sim = run('Chongyun N4 W1')
    expect(
      sim.hits
        .filter((h) => h.path[1] === 'hitlag')
        .map((h) => h.animationPause)
    ).toEqual([10, 9, 11, 11])
    expect(
      sim.hits.filter((h) => h.path[0] === 'constellation1').map((h) => h.t)
    ).toEqual([206, 211, 216])
  })

  it('retains the original field’s ATK snapshot for its expiry blade', () => {
    const sim = run('Chongyun E Q W12', {
      gear: { Chongyun: { sets: { NoblesseOblige: 4 } } },
    })
    const blade = sim.hits.find(
      (h) => h.label === 'Spirit Blade (A4, field expiry)'
    )!
    expect(blade.t).toBe(655)
    expect(blade.snapshotT).toBe(0)
    expect(blade.blunt).toBe(true)
    expect(blade.states?.find((s) => s.path[1] === 'asc4')?.value).toBe('')
  })

  it('allows burst blades to Shatter an existing Frozen aura', () => {
    const mona: KitModel = {
      characterKey: 'Mona',
      element: 'hydro',
      source: 'test',
      act(c) {
        c.hit(0, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'hydro',
          applies: true,
          durability: 100,
          icd: 'none',
          label: 'Hydro probe',
        })
        return { frames: 1 }
      },
    }
    const sim = run('Mona E -> Chongyun E Q W2', {
      members: ['Mona', 'Chongyun'],
      kits: { Mona: mona, Chongyun: kitModels.Chongyun },
      reactions: undefined,
    })
    const q = sim.actions.find(
      (a) => a.characterKey === 'Chongyun' && a.text === 'Q'
    )!.start
    expect(
      sim.hits.some((h) => h.label === 'Shattered' && h.t === q + 50)
    ).toBe(true)
  })

  const c6State = (hit: SimHit) =>
    hit.states?.find((s) => s.owner === 'Chongyun' && s.path[1] === 'c6')?.value

  it('checks C6 before each blade and uses that condition when evaluating damage', () => {
    const evaluated: unknown[] = []
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? 20000 : 0
    calculate.damage = (_member, attack) => {
      const off = attack.limits?.some(
        (s) => s.owner === 'Chongyun' && s.path[1] === 'c6' && s.hits === 0
      )
      evaluated.push(
        attack.states?.find((s) => s.owner === 'Chongyun' && s.path[1] === 'c6')
          ?.value ?? (off ? '' : undefined)
      )
      return [{ damage: 250, probability: 1 }]
    }
    const sim = run('Chongyun Q W1', {
      calculate,
      target: { radius: 2, distance: 2.4, maxHp: 1000 },
    })
    // An enemy at full HP is not below Chongyun's full HP. The first blade
    // damages it, so subsequent blades gain the bonus without changing blade 1.
    expect(sim.hits.filter((h) => h.tag === 'burst').map(c6State)).toEqual([
      '',
      'on',
      'on',
      'on',
    ])
    expect(evaluated).toEqual(['', 'on', 'on', 'on'])
  })

  it('requires the enemy HP percentage to be strictly below Chongyun’s current HP percentage', () => {
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? 20000 : 0
    calculate.damage = (member) => [
      { damage: member === 'Mona' ? 500 : 250, probability: 1 },
    ]
    const mona: KitModel = {
      characterKey: 'Mona',
      element: 'hydro',
      source: 'test',
      act(c) {
        c.drainHp('Chongyun', 0.5)
        c.hit(0, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'hydro',
          label: 'Enemy HP probe',
        })
        return { frames: 1 }
      },
    }
    const sim = run('Mona E -> Chongyun Q W1', {
      members: ['Mona', 'Chongyun'],
      kits: { Mona: mona, Chongyun: kitModels.Chongyun },
      calculate,
      target: { radius: 2, distance: 2.4, maxHp: 1000 },
    })
    expect(sim.hits.filter((h) => h.tag === 'burst').map(c6State)).toEqual([
      '',
      'on',
      'on',
      'on',
    ])
  })

  it('does not infer C6 from hits that deal zero damage', () => {
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? 20000 : 0
    calculate.damage = () => [{ damage: 0, probability: 1 }]
    const sim = run('Chongyun E Q W1', { calculate })
    expect(sim.hits.filter((h) => h.tag === 'burst').map(c6State)).toEqual([
      '',
      '',
      '',
      '',
    ])
  })

  it('stops evaluating damage at the standard enemy’s first damage while Chongyun is at full HP', () => {
    const evaluated: string[] = []
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? 20000 : 0
    calculate.damage = (_member, attack) => {
      evaluated.push(attack.description ?? '')
      return [{ damage: 250, probability: 1 }]
    }
    const sim = run('Chongyun E N4 Q W1', { calculate })
    // (the default enemy's HP, 999,999,999, is below Chongyun's full HP from its first damage on)
    expect(evaluated).toHaveLength(1)
    expect(sim.hits.filter((h) => h.tag === 'burst').map(c6State)).toEqual([
      'on',
      'on',
      'on',
      'on',
    ])
    // (an enemy of a set HP still counts every hit's damage)
    evaluated.length = 0
    run('Chongyun E N4 Q W1', {
      calculate,
      target: { radius: 2, distance: 2.4, maxHp: 1000 },
    })
    expect(evaluated.length).toBeGreaterThan(5)
  })

  it('evaluates no damage while he is drained below what the standard enemy has left', () => {
    let left = 0.5
    const mona: KitModel = {
      characterKey: 'Mona',
      element: 'hydro',
      source: 'test',
      act(c) {
        c.drainHp('Chongyun', 1 - left)
        return { frames: 1 }
      },
    }
    const evaluated: string[] = []
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? 20000 : 0
    calculate.damage = (_member, attack) => {
      evaluated.push(attack.description ?? '')
      return [{ damage: 250, probability: 1 }]
    }
    const c6After = () => {
      evaluated.length = 0
      const sim = run('Chongyun N1 -> Mona E -> Chongyun N2 E Q W1', {
        members: ['Mona', 'Chongyun'],
        kits: { Mona: mona, Chongyun: kitModels.Chongyun },
        calculate,
      })
      return sim.hits.filter((h) => h.tag === 'burst').map(c6State)
    }
    expect(c6After()).toEqual(['', '', '', ''])
    expect(evaluated).toHaveLength(1)
    // (close to full HP: the enemy's may be below it)
    left = 0.95
    expect(c6After()).toEqual(['', '', '', ''])
    expect(evaluated.length).toBeGreaterThan(5)
  })
})

describe("Anastasya's Palestar Edict: Doom needs the others' Sealing full", () => {
  const members: CharacterKey[] = ['Anastasya', 'Mitya']
  const run = (text: string, constellation = 0) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: { Anastasya: constellation, Mitya: 0 },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })
  const skills = (sim: ReturnType<typeof run>) =>
    sim.actions
      .filter((a) => a.characterKey === 'Anastasya' && a.text === 'E')
      .map((a) => ({ start: a.start, label: a.variant?.label }))
  const filledAt = (sim: ReturnType<typeof run>) =>
    (sim.resources ?? []).find(
      (w) =>
        w.owner === 'Anastasya' && w.name === 'Honor Sealing' && w.value === 120
    )?.start

  it('an E from 90 waits for the Sealing to fill, then is Doom', () => {
    const sim = run('Anastasya hE Q N3 D N3 E E E')
    // (the E comes from 90, before the Sealing is full; an N5's last 30 now lands before its E)
    expect(skills(sim)).toEqual([
      { start: filledAt(sim), label: 'Palestar Edict: Doom 1-Hit' },
      { start: expect.any(Number), label: 'Palestar Edict: Doom 2-Hit' },
      { start: expect.any(Number), label: 'Palestar Edict: Doom 3-Hit' },
    ])
    expect([...(sim.notes ?? [])].join(' ')).toContain(
      'waited for the others’ Sealing to fill'
    )
  })

  it('an E below 90 is a plain tap: the Blessing of Honor ends without Doom, and says so', () => {
    const sim = run('Anastasya hE Q E')
    expect(skills(sim)).toEqual([{ start: 915, label: undefined }])
    expect(filledAt(sim)).toBeUndefined()
    expect(
      sim.hits.some((h) => h.label.startsWith('Palestar Edict: Doom'))
    ).toBe(false)
    expect([...(sim.notes ?? [])].join(' ')).toContain('is a plain tap')
  })

  it('a Sealing that runs out in 14 s, held from 90, gives no Doom: the E waits for it, then taps', () => {
    const sim = run('Anastasya hE Q N3 E')
    const [e] = skills(sim)
    // (Sealed 100 frames into the Burst at 55; the Descender_Handler's 14 s end at 995)
    expect(e).toEqual({ start: 995, label: undefined })
    expect([...(sim.notes ?? [])].join(' ')).toContain(
      'ran out after 14 s at 119 of 120'
    )
  })

  it('C6: the Honor strike can be used before the Sealing fills', () => {
    const sim = run('Anastasya hE Q E N5', 6)
    expect(skills(sim)).toEqual([
      { start: 168, label: 'Palestar Edict: Doom 3-Hit (C6)' },
    ])
  })
})

describe('Citlali', () => {
  it('builds C6 Cifra points from the Nightsoul points Itzpapa consumes (max 40)', () => {
    const sim = simulateRotation({
      rotation: parseRotation('Citlali E Q W15', [
        { characterKey: 'Citlali', name: 'Citlali' },
      ]),
      members: ['Citlali'],
      elements: { Citlali: 'cryo' },
      constellations: { Citlali: 6 },
      repeats: 1,
      keep: 'all',
    })
    const values = sim.buffWindows
      .filter((w) => w.path.join('.') === 'Citlali.c6NsConsumed' && w.value)
      .sort((a, b) => a.start - b.start)
      .map((w) => Number(w.value))
    // a ramp (8 points a second while Opal Fire burns), not an instant cap
    expect(values.length).toBeGreaterThan(3)
    expect(values[0]).toBeLessThan(10)
    expect(Math.max(...values)).toBe(40)
    for (let i = 1; i < values.length; i++)
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1])
  })
})

describe('Eula kit', () => {
  /** Plays a rotation once (every member at `cons`) and keeps everything */
  const playOnce = (text: string, members: CharacterKey[], cons: number) =>
    play(text, members, { cons })

  /** Frames of the hits with a given label */

  it("resets Icetide Vortex's cooldown on the burst and its Lightfall Sword lands at 600 frames", () => {
    const sim = playOnce('Eula hE Q E N4 W8', ['Eula'], 0)
    const [, q, e] = sim.actions.map((a) => a.start)
    // no wait for the 10 s hold cooldown: the burst reset it
    expect(e - q).toBe(123)
    // the sword's status and explosion are on world time (Eula's hitlag does not delay them)
    expect(hitFrames(sim, 'Lightfall Sword')).toEqual([q + 600])
  })
  it("gains a Grimheart stack from the burst even with none up (A4's text)", () => {
    const sim = playOnce('Eula Q hE W1', ['Eula'], 0)
    expect(hitFrames(sim, 'Icewhirl Brand (1)').length).toBe(1)
  })
})

describe('Freminet kit (gcsim frames)', () => {
  /** Plays a rotation once (every member at `cons`) and keeps everything */
  const playOnce = (text: string, members: CharacterKey[], cons: number) =>
    play(text, members, { cons })

  /** Frames of the hits with a given label */

  it('keeps the normal combo across a wait, with its hitlag', () => {
    const sim = playOnce('Freminet N1 W1 N1', ['Freminet'], 0)
    // the wait starts at N1's hit (its earliest cancel); the next attack is N2
    expect(sim.actions.map((a) => a.start)).toEqual([0, 86])
    expect(
      sim.hits.filter((h) => h.tag === 'normal').map((h) => h.path)
    ).toEqual([
      ['normal', '0'],
      ['normal', '1'],
    ])
  })
  it("lengthens Upward Thrust's cancels by its hitlag", () => {
    const sim = playOnce('Freminet E W1', ['Freminet'], 0)
    expect(sim.waits?.[0]?.start).toBe(36)
  })
  it('detonates a Level 4 Shattering Pressure with a normal attack in Subnautical Hunter', () => {
    const sim = playOnce('Freminet Q E N2 N1', ['Freminet'], 0)
    expect(hitFrames(sim, 'Pers Time Frost')).toEqual([135, 171])
    expect(hitFrames(sim, 'Shattering Pressure (Physical Lv 4)')).toEqual([217])
  })
  it('checks Stalking at each step of a string, as gcsim does per attack', () => {
    // (the string starts just before Stalking ends: +2 stacks, then +1 and +1, so its third step
    // is a Normal Attack, not a Level 4 Shattering Pressure from stacks counted at the start)
    const sim = playOnce('Freminet Q E W8.2 N3 E', ['Freminet'], 0)
    expect(hitFrames(sim, 'Pers Time Frost')).toHaveLength(3)
    expect(hitFrames(sim, 'N3')).toHaveLength(1)
    expect(hitFrames(sim, 'Shattering Pressure (Physical Lv 4)')).toEqual([])
  })
})

describe('Ganyu Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it('Ganyu C2 gives Trail of the Qilin a second charge', () => {
    const second = (cons: number) =>
      run('Ganyu E E W1', ['Ganyu'], { Ganyu: cons }).actions[1].start
    expect(second(2)).toBe(28)
    expect(second(0)).toBeGreaterThanOrEqual(600)
  })

  it('Ganyu C1 shreds Cryo RES for 6 s from after each arrow and bloom hit', () => {
    const sim = run('Ganyu CA W8', ['Ganyu'], { Ganyu: 1 })
    const arrow = sim.hits.find((h) => h.label === 'Frostflake Arrow')!
    const bloom = sim.hits.find((h) => h.label === 'Frostflake Arrow Bloom')!
    expect(state(arrow, 'Ganyu.C1')).toBe('')
    expect(state(bloom, 'Ganyu.C1')).toBe('on')
    const end = Math.max(
      ...sim.buffWindows.filter((w) => w.path[1] === 'C1').map((w) => w.end)
    )
    expect(end).toBe(bloom.t + 360)
  })
})

describe('Ganyu aimed shot at the ground', () => {
  const sim = (
    text: string,
    members: CharacterKey[] = ['Ganyu'],
    cons: Cons = { Ganyu: 1 }
  ) => play(text, members, { cons })
  const charged = (text: string, cons?: Cons) =>
    sim(text, ['Ganyu'], cons).hits.filter((h) => h.tag === 'charged')
  const energy = (s: ReturnType<typeof sim>) =>
    s.hits
      .filter((h) => h.path.join('.').startsWith('_marker.flatEnergy'))
      .map((h) => h.t)
  const c1 = (s: ReturnType<typeof sim>) =>
    s.buffWindows
      .filter((w) => w.path.join('.') === 'Ganyu.C1')
      .map((w) => [w.start, w.end])

  it('CA[ground]: only the bloom hits, when it would anyway', () => {
    const plain = charged('Ganyu CA W8')
    const ground = charged('Ganyu CA[ground] W8')
    expect(plain.map((h) => h.label)).toEqual([
      'Frostflake Arrow',
      'Frostflake Arrow Bloom',
    ])
    expect(ground.map((h) => [h.label, h.t])).toEqual([
      ['Frostflake Arrow Bloom', plain[1].t],
    ])
    // (the same frames: the shot is aimed and loosed as any other)
    expect(sim('Ganyu CA[ground] W8').actions[0].frames).toBe(
      sim('Ganyu CA W8').actions[0].frames
    )
  })

  it('C1: its Energy and Cryo RES shred come with the bloom, the hit that lands', () => {
    const plain = sim('Ganyu CA W8')
    const ground = sim('Ganyu CA[ground] W8')
    expect(energy(plain)).toEqual([113])
    expect(energy(ground)).toEqual([131])
    expect(c1(ground)).toEqual([[131, 131 + 360]])
    const bloom = ground.hits.find((h) => h.label === 'Frostflake Arrow Bloom')!
    // (the shred is from after the hit that applies it)
    expect(
      bloom.states?.find((x) => x.path.join('.') === 'Ganyu.C1')?.value
    ).toBe('')
  })

  it('leaves the Pyro aura to the bloom: it melts instead of the arrow', () => {
    const reactions = (text: string) =>
      sim(text, ['Ganyu', 'Bennett'], {})
        .hits.filter((h) => h.characterKey === 'Ganyu' && h.tag === 'charged')
        .map((h) => [h.label, h.reaction ?? ''])
    expect(reactions('Bennett E -> Ganyu CA[ground] W3')).toEqual([
      ['Frostflake Arrow Bloom', 'melt'],
    ])
    expect(reactions('Bennett E -> Ganyu CA W3')[0]).toEqual([
      'Frostflake Arrow',
      'melt',
    ])
  })

  it('C6: the uncharged shot after an Ice Lotus at the ground is its bloom alone', () => {
    const s = sim('Ganyu E CA[ground] W8', ['Ganyu'], { Ganyu: 6 })
    const ca = s.actions.find((a) => a.text === 'CA[ground]')!
    expect(
      s.hits
        .filter((h) => h.tag === 'charged')
        .map((h) => [h.label, h.t - ca.start])
    ).toEqual([['Frostflake Arrow Bloom', 131 - 83]])
  })

  it('Accord, 1 Cryo: a shot at the ground by an Ice Lotus is the 300% bloom alone, with C1', () => {
    const s = sim('Ganyu E CA[ground] W8', ['Ganyu', 'Yelan'])
    const hits = s.hits.filter((h) => h.tag === 'charged')
    expect(hits.map((h) => [h.path.join('.'), h.t])).toEqual([
      ['lockedPassive.lotusBloom', 28 + 131],
    ])
    expect(c1(s)).toEqual([[28 + 131, 28 + 131 + 360]])
    expect(energy(s)).toEqual([28 + 131])
  })

  it('a weak point is the arrow’s: CA[weakspot] marks it, a shot at the ground has none', () => {
    const [arrow, bloom] = charged('Ganyu CA[weakspot] W8')
    expect([!!arrow.weakspot, !!bloom.weakspot]).toEqual([true, false])
    expect(
      charged('Ganyu CA[ground][weakspot] W8').some((h) => h.weakspot)
    ).toBe(false)
  })
})

describe('Ganyu Enlightened (7.4 beta)', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it('rains 3 giant shards when she is the only Cryo character, 3, 7.5 and 12 s in (game files: armed every 4.5 s, 3 s to fall)', () => {
    const sim = run('Ganyu Q W1000f', ['Ganyu', 'Xingqiu'])
    expect(hitFrames(sim, 'Celestial Shower (giant shard)')).toEqual([
      130 + 180,
      130 + 450,
      130 + 720,
    ])
    expect(hitFrames(sim, 'Celestial Shower')).toEqual([])
  })

  it('with 2+ Cryo characters, keeps the shards and raises their DMG every 3 s', () => {
    const sim = run('Ganyu Q W1000f', ['Ganyu', 'Rosaria'])
    expect(hitFrames(sim, 'Celestial Shower').length).toBeGreaterThan(0)
    expect(
      sim.buffWindows
        .filter((w) => w.path[1] === 'burstRamp')
        .map((w) => [w.value, w.start, w.end])
    ).toEqual([
      ['1', 302, 482],
      ['2', 482, 662],
      ['3', 662, 842],
      ['4', 842, 1031],
    ])
  })

  it('Accord gives Trail of the Qilin a charge (C0: 2, C2: 3)', () => {
    const starts = (cons: number) =>
      run('Ganyu E E E W1', ['Ganyu', 'Yelan'], { Ganyu: cons }).actions.map(
        (a) => a.start
      )
    expect(starts(0).slice(0, 2)).toEqual([0, 28])
    expect(starts(0)[2]).toBeGreaterThanOrEqual(600)
    expect(starts(2)).toEqual([0, 28, 56])
    // no Profound Yin character: no Accord
    expect(
      run('Ganyu E E W1', ['Ganyu', 'Xingqiu']).actions[1].start
    ).toBeGreaterThanOrEqual(600)
  })

  it('Accord, 1 Cryo: an arrow fired near an Ice Lotus consumes it for a 300% bloom', () => {
    const sim = run('Ganyu E CA CA W1', ['Ganyu', 'Yelan'])
    const lotus = sim.hits.filter(
      (h) => h.path.join('.') === 'lockedPassive.lotusBloom'
    )
    expect(lotus.map((h) => h.t)).toEqual([28 + 131])
    // the consumed Lotus vanishes without exploding (game files: its onKill skips its EndBoom once
    // an arrow selected it); its particles all came with its first hit
    expect(hitFrames(sim, 'Ice Lotus explosion')).toEqual([])
    expect(
      sim.hits
        .filter((h) => h.path[1] === 'turretParticles')
        .map((h) => [h.t, h.path[2]])
    ).toEqual([[13, '4']])
    expect(hitFrames(sim, 'Frostflake Arrow Bloom')).toHaveLength(1)
  })

  it('Accord, 2+ Cryo: each Trail of the Qilin gives a Sagefrost Codex stack for a 200% bloom 0.3 s after the arrow’s', () => {
    const sim = run('Ganyu E CA CA W5', ['Ganyu', 'Yelan', 'Rosaria'])
    expect(hitFrames(sim, 'Sagefrost Codex Bloom')).toEqual([28 + 131 + 18])
    expect(hitFrames(sim, 'Ice Lotus explosion')).toEqual([373])
    expect(hitFrames(sim, 'Frostflake Arrow Bloom')).toHaveLength(2)
    // (A1's +20% CRIT Rate from an earlier arrow is on that bloom too)
    const second = run('Ganyu CA E CA W5', ['Ganyu', 'Yelan', 'Rosaria'])
    const [codex] = hitFrames(second, 'Sagefrost Codex Bloom')
    expect(
      second.buffWindows
        .filter((w) => w.path.join('.') === 'Ganyu.A1')
        .some((w) => w.start <= codex && codex < w.end)
    ).toBe(true)
  })

  it('C2 Accord: Discernment ATK +50% for 10 s on Trail of the Qilin', () => {
    const sim = run('Ganyu E W1', ['Ganyu', 'Yelan'], { Ganyu: 2 })
    expect(
      sim.buffWindows
        .filter((w) => w.path[1] === 'c2Discernment')
        .map((w) => [w.start, w.end])
    ).toEqual([[0, 600]])
    expect(
      run('Ganyu E W1', ['Ganyu', 'Xingqiu'], { Ganyu: 2 }).buffWindows.filter(
        (w) => w.path[1] === 'c2Discernment'
      )
    ).toEqual([])
  })

  it('C6 Accord: the uncharged arrow and its bloom get +60% CRIT DMG', () => {
    const sim = run('Ganyu E CA CA W1', ['Ganyu', 'Yelan', 'Rosaria'], {
      Ganyu: 6,
    })
    const arrows = sim.hits.filter((h) => h.label === 'Frostflake Arrow')
    expect(arrows.map((h) => state(h, 'Ganyu.c6Crit'))).toEqual(['on', ''])
  })

  it('C1: blooms deal more DMG to enemies in Celestial Shower', () => {
    const sim = run('Ganyu Q W1', ['Ganyu', 'Rosaria'], { Ganyu: 1 })
    expect(
      sim.buffWindows
        .filter((w) => w.path[1] === 'c1Field')
        .map((w) => [w.start, w.end])
    ).toEqual([[122, 1022]])
  })
})

describe('Kaeya Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it("Kaeya C1's CRIT Rate needs a Cryo (or Frozen) enemy before the hit", () => {
    const sim = run('Kaeya N2 E N2 W1', ['Kaeya'], { Kaeya: 1 })
    const normals = sim.hits.filter((h) => h.tag === 'normal')
    expect(normals.map((h) => state(h, 'Kaeya.CryoC1'))).toEqual([
      '',
      '',
      'on',
      'on',
    ])
  })

  it("Kaeya's Glacial Waltz keeps the stats of the cast", () => {
    const sim = run('Kaeya Q W5', ['Kaeya'])
    const ticks = sim.hits.filter((h) => h.label === 'Glacial Waltz')
    expect(ticks.length).toBeGreaterThan(0)
    expect(ticks.every((h) => h.snapshotT === 0)).toBe(true)
  })
})

describe('Kamisato Ayaka Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it("Ayaka's Sprint infusion runs on her clock, so her hitlag extends it", () => {
    const sim = run('KamisatoAyaka D N5 N5 N5 W1', ['KamisatoAyaka'])
    const cryo = sim.hits.filter(
      (h) => h.tag === 'normal' && h.element === 'cryo'
    )
    // 20 + 300 world frames would end it; her own hitlag carries it past
    expect(Math.max(...cryo.map((h) => h.t))).toBeGreaterThan(320)
  })

  it('Ayaka C1 shortens Hyouka by its expected cooldown reduction', () => {
    const second = (cons: number) =>
      run('KamisatoAyaka E D N2 CA N2 CA N2 CA E W1', ['KamisatoAyaka'], {
        KamisatoAyaka: cons,
      }).actions.filter((a) => a.text === 'E')[1].start
    expect(second(1)).toBeLessThan(second(0))
  })

  it('Ayaka C6: Usurahi Butou covers a Charged Attack, then returns 10.5 s later on her clock', () => {
    const sim = run('KamisatoAyaka CA N2 CA W11 CA W1', ['KamisatoAyaka'], {
      KamisatoAyaka: 6,
    })
    const cas = sim.hits.filter((h) => h.tag === 'charged')
    expect(cas.map((h) => state(h, 'KamisatoAyaka.C6'))).toEqual([
      'c6',
      'c6',
      'c6',
      '',
      '',
      '',
      'c6',
      'c6',
      'c6',
    ])
  })
})

describe('Layla Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Layla's jump is the template's Girl jump", () => {
    const lead = (text: string) => {
      const sim = run(text, ['Layla'])
      return (
        sim.actions[sim.actions.length - 1].start -
        sim.actions[sim.actions.length - 2].start
      )
    }
    expect(lead('Layla J N1 W1')).toBe(31)
    expect(lead('Layla D J N1 W1')).toBe(34)
  })
})

describe('Mika Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Mika's A4 gives one Detector stack, after the active member's first hit under Eagleplume and Soulwind", () => {
    const sim = run('Mika Q E N5 N5 W1', ['Mika'], { Mika: 0 })
    const arrow = sim.hits.find((h) => h.label === 'Flowfrost Arrow')!
    const stacks = sim.buffWindows.filter(
      (w) => w.path[1] === 'a1DetectorStacks'
    )
    expect(stacks).toHaveLength(1)
    expect(stacks[0].start).toBe(arrow.t + 1)
  })

  it("Mika's Soulwind ATK SPD stops for normals that start after it ends on her clock", () => {
    const strings = run('Mika E N5 N5 N5 N5 N5 N5 W1', ['Mika']).actions.filter(
      (a) => a.text === 'N5'
    )
    // gcsim: 175 frames under Soulwind (talent 10), longer once it lapses mid-string
    expect(strings[0].frames).toBe(175)
    expect(strings[4].frames).toBeGreaterThan(175)
  })

  it("Mika's skill arrow pauses her: a wait starts at 19 + 4 frames", () => {
    const sim = run('Mika E W1', ['Mika'])
    expect(sim.waits![0].start).toBe(23)
  })
})

describe('Odette character-clock effects', () => {
  const members: CharacterKey[] = ['Odette', 'Mitya']
  const run = (text: string, odette = kitModels.Odette!, mitya?: KitModel) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Odette: 'cryo', Mitya: 'electro' },
      constellations: {},
      kits: { Odette: odette, Mitya: mitya ?? kitModels.Mitya },
      reactions: { onHit() {}, radianceAt: () => 'conduct' },
      repeats: 1,
      keep: 'all',
    })

  it('includes Coda final hitlag in its recovery without delaying its world-time DoT', () => {
    const sim = run('Odette E E Q')
    expect(sim.actions.map((a) => a.start)).toEqual([0, 41, 120])
    expect(
      sim.hits
        .filter((h) => h.label === "Coda at Dawn's Tolling (DoT)")
        .map((h) => h.t)
    ).toEqual([52, 61, 69])
    expect(
      sim.hits.find((h) => h.label.includes('Tolling (Stellar-Conduct)'))?.t
    ).toBe(103)
  })

  // Snow Swan's Dream starts with the Burst, not at the final slash (gcsim): the dump's
  // Avatar_Odette_ElementalBurst grants it (Odette_FinalAct) in Burst_Triggerability, on entering
  // the ElementalBurst state, the same step that starts the CD and summons the Dance Double.
  it('pauses pending burst attacks; Snow Swan’s Dream starts at the cast (game dump)', () => {
    const odette: KitModel = {
      ...kitModels.Odette!,
      onStart(c) {
        c.hit(110, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 7,
          label: 'External pause',
        })
      },
    }
    const sim = run('Odette Q W3', odette)
    expect(
      sim.hits
        .filter((h) => h.label === 'Presto: Bluebird Finale (Slash)')
        .map((h) => h.t)
    ).toEqual([119, 135, 147])
    expect(
      sim.hits.find((h) => h.label === 'Presto: Bluebird Finale (Final)')?.t
    ).toBe(151)
    const buff = sim.buffWindows.find(
      (w) => w.path.join('.') === 'Odette.burst'
    )
    // 20 s on Odette's clock from the cast (the External pause at 110 extends it as it reads)
    expect(buff).toMatchObject({
      start: 1,
      end: 1201,
      hitlag: 'recipient',
      recipient: 'Odette',
    })
  })

  it('keeps the Coda’s Stellar moves until the Double leaves, also past 20 s after a Burst refresh', () => {
    // Coda at 41 (its final hit at 103); the Burst ~10 s later refreshes the Double for 21 s more.
    const sim = run('Odette E E W10 Q W25')
    const q = sim.actions.find((a) => a.text === 'Q')!.start
    const stellarMoves = sim.hits.filter((h) =>
      /^"(Plume|Wing)" Dance Move \(Stellar/.test(h.label)
    )
    const plainMoves = sim.hits.filter((h) =>
      /^"(Plume|Wing)" Dance Move$/.test(h.label)
    )
    // past the old 20 s limit (Coda final hit + 1200 frames), every move still has its Stellar hit
    const late = plainMoves.filter((h) => h.t > 103 + 1200)
    expect(late.length).toBeGreaterThan(2)
    for (const m of late)
      expect(stellarMoves.some((s) => s.t === m.t)).toBe(true)
    // and nothing after the refreshed Double leaves (summoned 1 frame into the Burst, 1262 frames)
    expect(Math.max(...plainMoves.map((h) => h.t))).toBeLessThan(q + 1 + 1262)
  })

  it('a Double summoned after the last one left has no Stellar moves until its own Coda', () => {
    // the first Double (23 + 1262 frames) is gone well before the second E; no Coda follows it
    const sim = run('Odette E E W25 E W8')
    const second = sim.actions[2].start
    const hitsAfter = (re: RegExp) =>
      sim.hits.filter((h) => h.t > second && re.test(h.label))
    expect(hitsAfter(/^"(Plume|Wing)" Dance Move$/).length).toBeGreaterThan(2)
    expect(hitsAfter(/^"(Plume|Wing)" Dance Move \(Stellar/)).toHaveLength(0)
  })

  it('delays the first off-field Splendor transfer by Odette’s own normal hitlag', () => {
    const mitya: KitModel = {
      characterKey: 'Mitya',
      element: 'electro',
      source: 'test',
      act(c) {
        for (const t of [15, 19, 20])
          c.hit(t, {
            path: ['skill', 'probe'],
            tag: 'skill',
            element: 'electro',
            label: `Probe ${t}`,
          })
        return { frames: 100 }
      },
    }
    const sim = run('Odette E N1 -> Mitya E', kitModels.Odette!, mitya)
    expect(sim.actions[2].start).toBe(68)
    expect(
      rotationAttacks(sim).Mitya!.map(
        (a) => a.states?.find((s) => s.path[1] === 'a1TeamSplendor')?.value
      )
    ).toEqual(['0', '0', '1'])
  })
})

describe("Odette's buffs come only from her Skill and Burst", () => {
  const team: CharacterKey[] = ['Mitya', 'Anastasya', 'Danica', 'Odette']
  const attacksOf = (text: string) =>
    rotationAttacks(
      simulateRotation({
        rotation: parseRotation(
          text,
          team.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members: team,
        elements: Object.fromEntries(
          team.map((m) => [m, getCharEle(m)])
        ) as never,
        constellations: { Odette: 2 },
        repeats: 4,
        keep: 'last2',
      }),
      // her loadout has them on (as an earlier rotation's defaults leave them)
      (owner, path) =>
        owner !== 'Odette'
          ? undefined
          : path[1] === 'burst' || path[1] === 'c2NearOpponent'
            ? 'on'
            : path[1] === 'a1TeamSplendor'
              ? '4'
              : undefined
    )
  /** Whether every attack of `member` has Odette's `buff` off */
  const off = (
    attacks: ReturnType<typeof attacksOf>,
    member: CharacterKey,
    buff: string
  ) =>
    (attacks[member] ?? []).every((a) =>
      a.limits?.some(
        (l) => l.owner === 'Odette' && l.path[1] === buff && l.hits === 0
      )
    )

  it('are off for everyone when the rotation never uses them', () => {
    const attacks = attacksOf(
      'Danica E -> Mitya E -> Anastasya hE N3 Q N3 E N3'
    )
    for (const member of ['Mitya', 'Anastasya', 'Danica'] as const)
      for (const buff of ['burst', 'a1TeamSplendor', 'c2NearOpponent'])
        expect(off(attacks, member, buff)).toBe(true)
  })

  it('follow her Dance Double when she uses her Skill', () => {
    const attacks = attacksOf(
      'Odette E -> Danica E -> Mitya E -> Anastasya hE N3 Q N3 E N3'
    )
    expect(off(attacks, 'Anastasya', 'burst')).toBe(true)
    expect(
      attacks.Anastasya?.some((a) =>
        a.states?.some(
          (s) => s.path[1] === 'a1TeamSplendor' && Number(s.value) > 0
        )
      )
    ).toBe(true)
  })
})

describe('Qiqi Herald of Frost', () => {
  const members: CharacterKey[] = ['Qiqi', 'Keqing']
  const run = (text: string, probe?: KitModel) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Qiqi: 'cryo', Keqing: 'electro' },
      constellations: {},
      kits: { Qiqi: kitModels.Qiqi, Keqing: probe ?? kitModels.Keqing },
      gear: { Qiqi: { sets: { TenacityOfTheMillelith: 4 } } },
      reactions: { onHit() {}, radianceAt: () => 'conduct' },
      repeats: 1,
      keep: 'all',
    })

  it('delays the next ability by initial hitlag while deployable ticks freeze only the target', () => {
    const sim = run('Qiqi E Q W15')
    expect(sim.actions[1].start).toBe(65)
    expect(
      sim.hits
        .filter((h) => h.label === 'Herald of Frost (tick)')
        .map((h) => h.t)
    ).toEqual([96, 231, 291, 426, 486, 621, 681, 816, 876])
    const initial = sim.hitlagEvents?.find(
      (h) => h.characterKey === 'Qiqi' && h.animationPause === 7
    )
    expect(initial?.t).toBe(32)
    const deployable = sim.hits.filter(
      (h) =>
        h.path[0] === '_marker' &&
        h.enemyAnimationPause === 7 &&
        h.label !== 'Qiqi Herald initial hitlag'
    )
    expect(deployable.length).toBeGreaterThanOrEqual(9)
    expect(deployable.every((h) => h.animationPause === 0)).toBe(true)
  })

  it('captures skill stats before its own Tenacity proc and retains them after later buffs expire', () => {
    const sim = run('Qiqi E W15')
    const attacks = rotationAttacks(sim).Qiqi!.filter(
      (a) => a.path[0] === 'skill' && a.path[1] !== 'frostCoordDmg'
    )
    expect(attacks.some((a) => a.path[1] === 'tickDmg')).toBe(true)
    for (const attack of attacks) {
      expect(
        attack.statSnapshots
          ?.find((s) => s.stat === 'atk')
          ?.states.find(
            (s) => s.path.join('.') === 'TenacityOfTheMillelith.skill'
          )?.value ?? ''
      ).toBe('')
      expect(attack.statSnapshots?.some((s) => s.stat === 'cryo_dmg_')).toBe(
        true
      )
    }
    expect(
      attacks.some((a) =>
        a.states?.some(
          (s) => s.path.join('.') === 'TenacityOfTheMillelith.skill' && s.value
        )
      )
    ).toBe(true)
  })

  it('uses the triggering character clock for coordinated attack cooldowns', () => {
    const probe: KitModel = {
      characterKey: 'Keqing',
      element: 'electro',
      source: 'test',
      act(c) {
        for (const t of [0, 132, 142])
          c.hit(t, {
            path: ['skill', 'probe'],
            tag: 'skill',
            element: 'electro',
            label: 'Probe',
          })
        c.hit(20, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 10,
          label: 'Probe hitlag',
        })
        return { frames: 160 }
      },
    }
    const sim = run('Qiqi E -> Keqing E', probe)
    const start = sim.actions[1].start
    expect(
      sim.hits
        .filter(
          (h) =>
            h.label === 'Herald of Frost (coordinated attack)' && h.t > start
        )
        .map((h) => h.t - start)
    ).toEqual([1, 143])
  })

  it('keeps coordinated attacks and the Stellar buff for 17 seconds after the Herald spawns', () => {
    const probe: KitModel = {
      characterKey: 'Keqing',
      element: 'electro',
      source: 'test',
      act(c) {
        c.hit(0, {
          path: ['skill', 'probe'],
          tag: 'skill',
          element: 'electro',
          label: 'Probe',
        })
        return { frames: 1 }
      },
    }
    const beforeExpiry = run('Qiqi E -> Keqing W975f E W1', probe)
    const afterExpiry = run('Qiqi E -> Keqing W976f E W1', probe)
    const coord = (sim: typeof beforeExpiry) =>
      sim.hits.filter(
        (h) =>
          h.path.join('.') === 'skill.frostCoordDmg' && h.onField === 'Keqing'
      )
    expect(coord(beforeExpiry)).toHaveLength(1)
    expect(coord(beforeExpiry)[0].t).toBe(1052)
    expect(coord(afterExpiry)).toHaveLength(0)
    const herald = beforeExpiry.hits.find(
      (hit) => hit.path.join('.') === 'skill.castDmg'
    )!
    expect(afterExpiry.buffWindows).toContainEqual(
      expect.objectContaining({
        path: ['Qiqi', 'QiqiLk'],
        value: 'on',
        start: herald.t,
        end: herald.t + 1020,
      })
    )
    expect(
      afterExpiry.hits.filter((hit) => hit.label === 'Herald of Frost (tick)')
    ).toHaveLength(9)
  })

  it('tags the additional burst hit as direct Stellar Conduct', () => {
    const hit = run('Qiqi Q').hits.find((h) =>
      h.label.includes('(Stellar-Conduct)')
    )
    expect(hit?.tag).toBe('directStellarConduct')
  })

  it("C6's Glimpse of Mystery is off on every hit with no Burst to give it, whatever her loadout says", () => {
    const sim = simulateRotation({
      rotation: parseRotation(
        'Qiqi E -> Keqing N3 E',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Qiqi: 'cryo', Keqing: 'electro' },
      constellations: { Qiqi: 6 },
      kits: { Qiqi: kitModels.Qiqi, Keqing: kitModels.Keqing },
      reactions: { onHit() {}, radianceAt: () => 'conduct' },
      repeats: 1,
      keep: 'all',
    })
    const attacks = rotationAttacks(sim, (owner, path) =>
      owner === 'Qiqi' && path[1] === 'QiqiC6' ? 'on' : undefined
    )
    const keqing = attacks.Keqing ?? []
    expect(keqing.length).toBeGreaterThan(0)
    for (const attack of keqing)
      expect(
        attack.limits?.some((l) => l.path[1] === 'QiqiC6' && l.hits === 0)
      ).toBe(true)
  })
})

describe('Rosaria Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it('Rosaria C1 speeds up the normals after her first (assumed CRIT) hit', () => {
    const hits = (cons: number) =>
      run('Rosaria N3 W2', ['Rosaria'], { Rosaria: cons })
        .hits.filter((h) => h.tag === 'normal')
        .map((h) => h.t)
    // gcsim's C6 frame matrix with an N1 crit: [9, 40, 75, 84]
    expect(hits(0)).toEqual([9, 40, 77, 86])
    expect(hits(1)).toEqual([9, 40, 75, 84])
    const sim = run('Rosaria N3 W2', ['Rosaria'], { Rosaria: 1 })
    const n1 = sim.hits.find((h) => h.label === 'N1')!
    const n2 = sim.hits.find((h) => h.label === 'N2')!
    // the hit that triggers it is not buffed itself
    expect(state(n1, 'Rosaria.RosariaC1')).toBe('')
    expect(state(n2, 'Rosaria.RosariaC1')).toBe('on')
  })

  it('Rosaria C6 refreshes the Physical RES shred on every Rites hit, after the hit', () => {
    const sim = run('Rosaria Q W16', ['Rosaria'], { Rosaria: 6 })
    const rites = sim.hits.filter((h) => h.tag === 'burst')
    expect(state(rites[0], 'Rosaria.DilucC6')).toBe('')
    expect(state(rites[1], 'Rosaria.DilucC6')).toBe('on')
    const last = rites[rites.length - 1]
    const end = Math.max(
      ...sim.buffWindows
        .filter((w) => w.path[1] === 'DilucC6')
        .map((w) => w.end)
    )
    expect(end).toBe(last.t + 600)
  })

  it('Rosaria waits start at the earliest cancel of her skill and burst', () => {
    for (const [text, lead] of [
      ['Rosaria E W1', 42],
      ['Rosaria Q W1', 61],
    ] as const) {
      const sim = run(text, ['Rosaria'])
      expect(sim.waits![0].start - sim.actions[0].start).toBe(lead)
    }
  })
})

describe('Sandrone Kit', () => {
  const members: CharacterKey[] = ['Sandrone', 'Mitya']
  const run = (text: string, constellation: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Sandrone: 'cryo', Mitya: 'electro' },
      constellations: { Sandrone: constellation },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })

  it('C6 fires a Condensed Cluster Beam 5 frames after each beam from the third, and C2 stacks the beams', () => {
    const sim = run('Sandrone C W1', 6)
    const beams = sim.hits.filter((h) => h.path[1]?.startsWith('beam'))
    const clusters = sim.hits.filter((h) => h.path[0] === 'constellation6')
    expect(clusters.map((h) => h.t)).toEqual(beams.slice(2).map((h) => h.t + 5))
    expect(
      beams.map(
        (h) => h.states?.find((s) => s.path[1] === 'c2Stacks')?.value ?? ''
      )
    ).toEqual(beams.map((_, i) => `${Math.min(i + 1, 3)}`))
    // the wait after the charge starts with the channel's first tick (gcsim's CanQueueAfter)
    expect(sim.waits![0].start - sim.actions[0].start).toBe(25 + 18)
  })
})

describe('Sandrone Overdrive', () => {
  const members: CharacterKey[] = ['Sandrone']
  const run = (text: string) =>
    simulateRotation({
      rotation: parseRotation(text, [
        { characterKey: 'Sandrone', name: 'Sandrone' },
      ]),
      members,
      constellations: { Sandrone: 0 },
      elements: { Sandrone: 'cryo' },
      repeats: 1,
      keep: 'all',
    })

  describe('Sandrone Power Overdrive', () => {
    it('fires every 24 frames after a full Decoding charge, until Decoding Power is under 50', () => {
      // (Power Overdrive begins 19 frames after Decoding Power is full: the 3rd beam's charge
      // fills it, so the next charge waits for it)
      const sim = run('Sandrone CA W4 CA W5')
      const shots = sim.hits.filter((h) => h.label === 'Power Overdrive')
      expect(sim.warnings).toEqual([])
      expect(shots.length).toBeGreaterThan(5)
      expect(shots[1].t - shots[0].t).toBe(24)
      // Decoding Power decays from 100 to under 50 in about 10 s on field
      expect(shots.at(-1)!.t - shots[0].t).toBeLessThanOrEqual(600)
    })
    it('is not available before Decoding Power reaches its maximum', () => {
      const sim = run('Sandrone CA W5')
      expect(
        sim.hits.filter((h) => h.label === 'Power Overdrive')
      ).toHaveLength(0)
    })
  })

  describe('Sandrone Decoding charges (gcsim b107b5d)', () => {
    it('releases each charge after 3 beams: CA E Q CA E CA E keeps gcsim’s timeline', () => {
      const sim = run('Sandrone CA E Q CA E CA E')
      expect(sim.warnings).toEqual([])
      // gcsim: charge@1 skill@225 burst@231 charge@359 skill@558 charge@604 skill@803
      expect(sim.actions.map((a) => a.start)).toEqual([
        0, 224, 230, 358, 557, 603, 802,
      ])
      expect(
        sim.hits.filter((h) => h.label.startsWith('Condensed Beam'))
      ).toHaveLength(9)
      expect(sim.hits.filter((h) => h.label === 'Sweeping Fire')).toHaveLength(
        27
      )
    })
    it('repairs Fagio while she hovers: a Skill cancelled at once leaves Decoding Power', () => {
      // E Q cancels the Skill at 6 frames: 70 + 10 repaired. The Burst's 128 frames of decay
      // (25 every 30 on field) bring a full Fagio from 100 to under 21.2: the next charge fires 3.
      const sim = run('Sandrone CA E Q CA')
      expect(
        sim.hits.filter((h) => h.label.startsWith('Condensed Beam'))
      ).toHaveLength(6)
    })
    it('normal attacks into a charge take their whole animation (53, 46, 87 frames)', () => {
      // gcsim: attack@1 charge@64 (53 + 10 hitlag)
      const sim = run('Sandrone N1 CA')
      expect(sim.actions[1].start - sim.actions[0].start).toBe(63)
    })
  })

  describe('Sandrone charges with a number of beams (CA[beams=N], gcsim charge[beams=N])', () => {
    const parse = (text: string, who: CharacterKey[] = ['Sandrone']) =>
      parseRotation(
        text,
        who.map((characterKey) => ({ characterKey, name: characterKey }))
      )
    it('reads the beams of a Charged Attack, for Sandrone only', () => {
      const own = parse('Sandrone CA[beams=2] C[beams = 1] CA')
      expect(own.warnings).toEqual([])
      expect(own.steps[0].actions.map((a) => a.beams)).toEqual([
        2,
        1,
        undefined,
      ])
      const other = parse('Odette CA[beams=2]', ['Odette'])
      expect(other.steps[0].actions[0].beams).toBeUndefined()
      expect(other.warnings[0]).toContain('only Sandrone')
      expect(parse('Sandrone CA[beams=7]').warnings[0]).toContain(
        '1 to 6 beams'
      )
    })
    it('notes the CA[beams=N] syntax when a rotation writes a plain CA', () => {
      const syntax = (text: string) =>
        [...run(text).notes].find((n) => n.includes('"CA[beams='))
      expect(syntax('Sandrone CA E')).toContain('after 3 condensed beams')
      expect(syntax('Sandrone CA E')).toContain('(1 to 3, up to 6 from C1)')
      expect(syntax('Sandrone CA[beams=2] E')).toBeUndefined()
      const c1 = simulateRotation({
        rotation: parseRotation('Sandrone CA E', [
          { characterKey: 'Sandrone', name: 'Sandrone' },
        ]),
        members,
        constellations: { Sandrone: 1 },
        elements: { Sandrone: 'cryo' },
        repeats: 1,
        keep: 'all',
      })
      expect([...c1.notes].find((n) => n.includes('CA[beams=6]'))).toContain(
        'Sandrone (C1+)'
      )
    })
    it('warns when a Charged Attack fires no condensed beams (a second one in a row at C0)', () => {
      const none = (text: string) =>
        run(text).warnings.filter((w) => w.includes('fired no condensed beams'))
      expect(none('Sandrone CA CA E')).toEqual([
        'Sandrone: "CA" fired no condensed beams: Fagio\'s Decoding Power was too high for any.',
      ])
      expect(none('Sandrone CA E CA E')).toEqual([])
    })
    it('releases the charge after that many beams', () => {
      // gcsim: charge[beams=2]@1 skill@165, charge[beams=1]@1 skill@105
      const two = run('Sandrone CA[beams=2] E')
      expect(two.actions[1].start - two.actions[0].start).toBe(164)
      expect(
        two.hits.filter((h) => h.label.startsWith('Condensed Beam'))
      ).toHaveLength(2)
      const one = run('Sandrone CA[beams=1] E')
      expect(one.actions[1].start - one.actions[0].start).toBe(104)
    })
    it('fires 6 beams at most from C1, 3 before, and says when it fired fewer', () => {
      const c1 = simulateRotation({
        rotation: parseRotation('Sandrone CA[beams=4] E', [
          { characterKey: 'Sandrone', name: 'Sandrone' },
        ]),
        members,
        constellations: { Sandrone: 1 },
        elements: { Sandrone: 'cryo' },
        repeats: 1,
        keep: 'all',
      })
      // gcsim (C1): charge[beams=4]@1 skill@285
      expect(c1.actions[1].start - c1.actions[0].start).toBe(284)
      const c0 = run('Sandrone CA[beams=4] E')
      expect(
        c0.hits.filter((h) => h.label.startsWith('Condensed Beam'))
      ).toHaveLength(3)
      expect([...c0.notes].some((n) => n.includes('3 beams at most'))).toBe(
        true
      )
    })
  })

  describe('Sandrone charge windup (gcsim b107b5d)', () => {
    // gcsim adds 25 frames of windup when she starts a charge from Idle, a dash, a jump or a swap;
    // after a cancel (her last animation still going) there is none
    const lengthOfCharge = (text: string) => {
      const sim = run(text)
      const charge = [...sim.actions].reverse().find((a) => a.text === 'CA')!
      return (
        sim.actions.find((a) => a.start > charge.start)!.start - charge.start
      )
    }
    it('starts from Idle after a wait that outlasts her last animation', () => {
      // gcsim: skill; wait(120); charge -> 224; skill; charge -> 199
      expect(lengthOfCharge('Sandrone E W2 CA E')).toBe(224)
      expect(lengthOfCharge('Sandrone E CA E')).toBe(199)
      // a wait inside the Skill's animation: the charge still cancels it
      expect(lengthOfCharge('Sandrone E W10f CA E')).toBe(199)
    })
    it('counts the normal attack’s whole animation and hitlag before Idle', () => {
      // gcsim: attack; charge -> 199; attack; wait(60); charge -> 224
      expect(lengthOfCharge('Sandrone N1 CA E')).toBe(199)
      expect(lengthOfCharge('Sandrone N1 W1 CA E')).toBe(224)
      expect(lengthOfCharge('Sandrone Q CA E')).toBe(199)
      expect(lengthOfCharge('Sandrone Q W1 CA E')).toBe(224)
    })
  })
})

describe('Shenhe Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Shenhe's burst DoT keeps the stats from just before the field's first A1 tick", () => {
    const sim = run('Shenhe Q W20', ['Shenhe'], { Shenhe: 2 })
    const dot = sim.hits.filter((h) => h.label.endsWith('(DoT)'))
    expect(dot).toHaveLength(18)
    expect(dot.every((h) => h.snapshotT === 46)).toBe(true)
    // the field's buffs last until 0.6 s after its last 18-frame check
    const field = sim.buffWindows.filter((w) => w.path[1] === 'asc1')
    expect(field[0].start).toBe(47)
    expect(field.at(-1)!.end).toBe(47 + 18 * Math.floor(1079 / 18) + 36)
  })
})

describe('Shenhe Enlightened (7.4 beta)', () => {
  const press: SimHit = {
    t: 10,
    characterKey: 'Shenhe',
    onField: 'Shenhe',
    path: ['skill', 'press'],
    tag: 'skill',
    element: 'cryo',
    label: 'press',
  }
  const hit = (
    t: number,
    characterKey: CharacterKey,
    element: SimHit['element'],
    tag: SimHit['tag'] = 'burst'
  ): SimHit => ({
    t,
    characterKey,
    onField: characterKey,
    path: [tag, 'dmg'],
    tag,
    element,
    label: `${characterKey} ${t}`,
  })
  /** How many of the hits after the press Icy Quill boosts */
  const boosted = (
    hits: SimHit[],
    cons: number,
    members: CharacterKey[] = ['Shenhe', 'Ganyu']
  ) => {
    const { buffs } = kitModels.Shenhe!.countedBuffs!(
      [press, ...hits],
      cons,
      members
    )
    return [...buffs[0].hits].filter((i) => i > 0).length
  }
  const ganyuBursts = Array.from({ length: 12 }, (_, i) =>
    hit(20 + i, 'Ganyu', 'cryo')
  )

  it('C1: a press’s quills trigger 2 more times', () => {
    expect(boosted(ganyuBursts, 0)).toBe(5)
    expect(boosted(ganyuBursts, 1)).toBe(7)
  })

  it('C6: Normal and Charged Attacks are boosted for the quill’s duration, quota used up or not', () => {
    const normal = hit(40, 'Ganyu', 'cryo', 'normal')
    expect(boosted([...ganyuBursts, normal], 6)).toBe(8)
    expect(
      boosted([...ganyuBursts, hit(700, 'Ganyu', 'cryo', 'normal')], 6)
    ).toBe(7)
  })

  it('Accord: Enlightened members’ Hydro DMG triggers the quills too', () => {
    const yelan = Array.from({ length: 3 }, (_, i) =>
      hit(20 + i, 'Yelan', 'hydro')
    )
    expect(boosted(yelan, 0, ['Shenhe', 'Yelan', 'HuTao'])).toBe(3)
    // no Accord: no Radiant Yang character
    expect(boosted(yelan, 0, ['Shenhe', 'Yelan'])).toBe(0)
    // a Hydro member who is not Enlightened
    expect(
      boosted([hit(20, 'Xingqiu', 'hydro')], 0, ['Shenhe', 'Xingqiu', 'HuTao'])
    ).toBe(0)
  })
})

describe('Skirk', () => {
  /** A Frozen reaction (by a teammate) at each of these frames (after the first hit, at 11) */
  const freezes = (frames: number[]): RotationReactions => {
    let done = false
    return {
      onHit(ctx) {
        if (done) return
        done = true
        for (const t of frames)
          ctx.hit(t - ctx.now, {
            characterKey: 'Furina',
            path: ['_reaction', 'frozen'],
            tag: 'other',
            element: 'cryo',
            label: 'frozen',
          })
      },
    }
  }
  const run = (text: string, cons: number, reactions: RotationReactions) => {
    const members: CharacterKey[] = ['Skirk', 'Furina']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Skirk: 'cryo', Furina: 'hydro' },
      constellations: { Skirk: cons },
      repeats: 1,
      keep: 'all',
      reactions,
    })
  }
  const extinction = (sim: ReturnType<typeof run>) =>
    sim.hits
      .filter((h) => h.characterKey === 'Skirk' && h.tag === 'normal')
      .map(
        (h) =>
          h.states?.find((s) => s.path[1] === 'burstVoidAbsorb')?.value ?? '-'
      )

  it('absorbs the Void Rifts with Havoc: Extinction (A1) for its 10 Normal Attack hits', () => {
    // two rifts before the flash (a third Frozen inside the 2.5 s ICD makes none)
    const sim = run('Skirk N1 W4 E Q N5 N5 W1', 0, freezes([20, 80, 200]))
    expect(sim.warnings).toEqual([])
    const values = extinction(sim)
    // the N1 before the flash is not covered; then 10 hits with 2 rifts' bonus
    expect(values[0]).toBe('-')
    expect(values.slice(1, 11)).toEqual(Array(10).fill('2'))
    expect(values.slice(11).every((v) => v === '-')).toBe(true)
  })

  it('summons a C1 blade per absorbed rift, and C6 stacks for Ruin and the flash N3 / N5', () => {
    const sim = run('Skirk N1 W4 E Q N5 N5 W1', 6, freezes([20, 200]))
    expect(sim.hits.filter((h) => h.label === 'Far to Fall (C1)')).toHaveLength(
      2
    )
    // 2 stacks: the first flash N3 and N5 each spend one (3 coordinated hits)
    const sever = sim.hits.filter(
      (h) => h.label === 'Havoc: Sever (Normal, C6)'
    )
    expect(sever).toHaveLength(6)
    // Havoc: Ruin spends all of them at once
    const ruin = run('Skirk N1 W4 Q W3', 6, freezes([20, 200]))
    expect(
      ruin.hits.filter((h) => h.label === 'Havoc: Sever (Burst, C6)')
    ).toHaveLength(0)
    const held = run('Skirk N1 W4 hE W1 Q W3', 6, freezes([20, 200]))
    expect(
      held.hits.filter((h) => h.label === 'Havoc: Sever (Burst, C6)')
    ).toHaveLength(2)
  })

  it('casts Havoc: Ruin below 50 Subtlety (bursts ignore their cost) and notes it', () => {
    const sim = run('Skirk Q W3 Q', 0, { onHit() {} })
    expect(sim.warnings).toEqual([])
    expect(sim.notes.some((n) => n.includes('below 50'))).toBe(true)
  })
})

describe('Cryo Traveler constellations', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('C2: crystal hits grant the active member EM; C6: Frostglow buffs the party', () => {
    const sim = run('TravelerCryo E W14 Q W2', ['TravelerCryo', 'Bennett'], {
      TravelerCryo: 6,
    })
    expect(
      sim.buffWindows.some(
        (w) =>
          w.path.join('.') === 'TravelerCryo.c2Crystal' &&
          w.recipient === 'TravelerCryo'
      )
    ).toBe(true)
    const c6 = sim.buffWindows.find(
      (w) => w.path.join('.') === 'TravelerCryo.burstFrostglow'
    )!
    expect(Number(c6.value)).toBeGreaterThan(0)
    expect(c6.end - c6.start).toBe(900)
  })
})

describe('Cryo Traveler', () => {
  const members: CharacterKey[] = ['TravelerCryo', 'Fischl']
  const run = (text: string, pulses: number[] = [], conduct = true) => {
    const probe: KitModel = {
      characterKey: 'Fischl',
      element: 'electro',
      source: 'test',
      act: () => ({ frames: 1 }),
      onStart(c) {
        for (const delay of pulses)
          c.hit(delay, {
            path: ['burst', 'dmg'],
            tag: 'directStellarConduct',
            element: 'electro',
            label: 'Stellar probe',
          })
      },
    }
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { TravelerCryo: 'cryo', Fischl: 'electro' },
      constellations: { TravelerCryo: 0 },
      repeats: 1,
      keep: 'all',
      kits: { TravelerCryo: kitModels.TravelerCryo, Fischl: probe },
      reactions: {
        onHit() {},
        radianceAt: () => (conduct ? 'conduct' : undefined),
      },
    })
  }

  it('converts ordinary on-field attacks during Stellar Conduct and queues their coordinated crystals', () => {
    const sim = run('TravelerCryo E N5 N1 C Q W1')
    expect(sim.warnings).toEqual([])
    const normal = sim.hits.filter((h) => h.tag === 'normal')
    expect(normal).toHaveLength(6)
    expect(
      normal.every(
        (h) =>
          h.element === 'cryo' &&
          h.states?.some((s) => s.path[1] === 'a1ScStar' && s.value === 'on')
      )
    ).toBe(true)
    for (const h of normal)
      expect(
        sim.hits.some((c) => c.label === 'Frostpierce Star' && c.t === h.t + 12)
      ).toBe(true)
    expect(
      sim.hits
        .filter((h) => h.label.startsWith('Charged Attack'))
        .every((h) => h.element === 'cryo')
    ).toBe(true)
  })

  it('requires three Icepoint stacks and an active Star, consumes the stacks, and respects Freezing Ice’s cooldown', () => {
    const sim = run(
      'TravelerCryo E W4 C C W1',
      [0, 1, 119, 120, 239, 240, 400, 520, 640]
    )
    const freezing = sim.hits.filter((h) => h.label === 'Freezing Ice')
    expect(freezing).toHaveLength(2)
    expect(freezing.map((h) => h.path.join('.'))).toEqual([
      'lockedPassive.stellarconductDmg1',
      'lockedPassive.stellarconductDmg2',
    ])
    expect(
      freezing.every((h) => h.tag === 'directStellarConduct' && !h.applies)
    ).toBe(true)
    expect(
      sim.hits.filter((h) => h.label.startsWith('Charged Attack'))
    ).toHaveLength(2)
    expect(
      run('TravelerCryo W5 C W1', [0, 120, 240]).hits.some(
        (h) => h.label === 'Freezing Ice'
      )
    ).toBe(false)
  })

  it('uses Traveler’s character clock for Icepoint’s shared two-second gain ICD', () => {
    const text = 'TravelerCryo E N1 W4 C W1'
    expect(
      run(text, [0, 120, 240]).hits.some((h) => h.label === 'Freezing Ice')
    ).toBe(false)
    expect(
      run(text, [0, 126, 246]).hits.filter((h) => h.label === 'Freezing Ice')
    ).toHaveLength(2)
  })

  it('adds two Frostglow stacks on Freezing Ice and consumes eight stacks for five burst hits', () => {
    const sim = run('TravelerCryo E W4 C N5 Q W2', [0, 120, 240])
    const burst = sim.hits.filter((h) =>
      h.label.startsWith('Frostbound Javelin')
    )
    expect(burst).toHaveLength(5)
    expect(
      burst.every((h) =>
        h.states?.some((s) => s.path[1] === 'burstFrostglow' && s.value === '8')
      )
    ).toBe(true)
  })

  it('pauses periodic Frostpierce Star tasks with Traveler’s normal hitlag', () => {
    const sim = run('TravelerCryo E N5 W10', [], false)
    expect(
      sim.hits
        .filter((h) => h.label === 'Frostpierce Star')
        .slice(0, 2)
        .map((h) => h.t)
    ).toEqual([225, 238])
    expect(
      sim.hits
        .filter((h) => h.tag === 'normal')
        .every((h) => h.element === 'physical')
    ).toBe(true)
  })
})

describe('Charlotte (kqmsim internal/characters/charlotte)', () => {
  const frames = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)

  it('tap E: its mark ticks every 1.5 s while its 6.8 s (360 + 48 f) last, from the hit at 31 f', () => {
    const sim = play('Charlotte E W10', ['Charlotte'])
    expect(frames(sim, 'skill.photoPressDmg')).toEqual([31])
    expect(frames(sim, 'skill.snapMarkDmg')).toEqual([121, 211, 301, 391])
  })

  it('hold E: its mark ticks every 1.5 s while its 12.9 s (720 + 54 f) last, from the hit at hold + 111 f', () => {
    const sim = play('Charlotte hE W15', ['Charlotte'])
    expect(frames(sim, 'skill.photoHoldDmg')).toEqual([112])
    expect(frames(sim, 'skill.focusMarkDmg')).toEqual([
      202, 292, 382, 472, 562, 652, 742, 832,
    ])
  })

  it('Spiritbreath Thorn: 30 f after a Charged Attack, once per 6 s', () => {
    const sim = play('Charlotte CA CA CA W1 CA W5 CA W2', ['Charlotte'])
    expect(frames(sim, 'charged.dmg')).toEqual([67, 151, 235, 319, 640])
    expect(frames(sim, 'charged.thornDmg')).toEqual([97, 670])
  })

  it('Q: the cast hit and 8 Kamera hits, each healing (the cast the party, a Kamera the active member)', () => {
    const sim = play('Charlotte Q W5', ['Charlotte', 'Bennett'])
    expect(frames(sim, 'burst.skillDmg')).toEqual([53])
    expect(frames(sim, 'burst.kameraDmg')).toEqual([
      95, 119, 143, 166, 179, 203, 226, 249,
    ])
    expect(frames(sim, '_heal.burst.castHeal')).toEqual([53])
    expect(frames(sim, '_heal.burst.kameraHeal')).toEqual(
      frames(sim, 'burst.kameraDmg')
    )
  })

  it('C1: a Burst heal starts Verification on each member it reaches: a heal now and every 2 s for 6 s', () => {
    const sim = play('Charlotte Q W8', ['Charlotte', 'Bennett'], { cons: 1 })
    expect(frames(sim, '_heal.constellation1.heal')).toEqual([
      53, 53, 173, 173, 293, 293, 413, 413,
    ])
  })

  it('C4: Burst hits on a marked enemy restore 2 Energy each, 5 times per 20 s', () => {
    const sim = play('Charlotte E Q W5', ['Charlotte', 'Bennett'], { cons: 4 })
    expect(frames(sim, '_marker.flatEnergy.2')).toEqual([
      95, 137, 161, 185, 208,
    ])
    expect(
      play('Charlotte Q W5', ['Charlotte'], { cons: 4 }).hits.some(
        (h) => h.path[0] === '_marker'
      )
    ).toBe(false)
  })
})

describe('Chongyun field modifiers and C4', () => {
  it('A1’s attack speed and C2’s −15% cooldown last 2.1 s from the field’s last refresh, the infusion its own 3 s (game files: Avatar_Chongyun_IceCrystal)', () => {
    const seen: { now: number; speed: number }[] = []
    const kaeya: KitModel = {
      characterKey: 'Kaeya',
      element: 'cryo',
      source: 'test',
      act(c) {
        seen.push({ now: c.now, speed: c.attackSpeed })
        c.hit(0, {
          path: ['normal', '0'],
          tag: 'normal',
          element: 'physical',
          applies: true,
          label: 'Kaeya probe',
        })
        return { frames: 1, cooldown: { key: 'skill', frames: 100 } }
      },
    }
    const sim = play('Chongyun E -> Kaeya W640f E E E', ['Chongyun', 'Kaeya'], {
      cons: { Chongyun: 6 },
      kits: { Chongyun: kitModels.Chongyun, Kaeya: kaeya },
    })
    // (the field's last refresh at 636: A1 and C2 to 762, the infusion (3 s at C5) to 816)
    expect(seen.map((s) => s.now)).toEqual([707, 792, 892])
    expect(seen.map((s) => s.speed)).toEqual([0.08, 0, 0])
    expect(
      sim.hits.filter((h) => h.label === 'Kaeya probe').map((h) => h.element)
    ).toEqual(['cryo', 'cryo', 'physical'])
  })

  it('C4: 1 Energy from his hit once it applied its Cryo, only while he is on the field (kqmsim cons.go: the Skill hit first; game: Avatar_Chongyun_HitReviveElemEnergy)', () => {
    const sim = play('Chongyun E N4 Q -> Diluc N2 W5', ['Chongyun', 'Diluc'], {
      cons: { Chongyun: 6 },
    })
    const c4 = sim.hits.filter((h) => h.label === 'Chongyun C4')
    expect(c4.map((h) => h.t)).toEqual([36, 256])
    expect(c4.map((h) => h.path[2])).toEqual(['1', '1'])
    // (the field's expiry blade lands with Diluc on the field: no Energy)
    expect(hitFrames(sim, 'Spirit Blade (A4, field expiry)')).toEqual([655])
  })
})

describe('Chongyun Enlightened (7.4 beta game files)', () => {
  const blades = (sim: ReturnType<typeof play>) =>
    hitFrames(sim, 'Spirit Blade (Enlightenment)')

  it('Accord: his normal hits in the field call Spirit Blades (40% of Layered Frost, Skill DMG) once every 3 s, 0.7 s after the hit', () => {
    const sim = play('Chongyun E N4 N4 N4 W1', ['Chongyun', 'Xianyun'])
    const n = sim.hits
      .filter((h) => h.characterKey === 'Chongyun' && h.tag === 'normal')
      .map((h) => h.t)
    const b = blades(sim)
    expect(b[0]).toBe(n[0] + 42)
    expect(b.every((t, i) => i === 0 || t - b[i - 1] >= 180)).toBe(true)
    // each lowers Cryo RES as A4's own blade does
    const res = sim.buffWindows.filter((w) => w.path[1] === 'asc4')
    expect(res.map((w) => [w.start, w.end - w.start])).toEqual(
      expect.arrayContaining(b.map((t) => [t, 480]))
    )
    const blade = sim.hits.find(
      (h) => h.label === 'Spirit Blade (Enlightenment)'
    )!
    expect([blade.tag, blade.element, blade.path.join('.')]).toEqual([
      'skill',
      'cryo',
      'lockedPassive.bladeDmg',
    ])
    // no Profound Yin character: no Accord
    expect(blades(play('Chongyun E N4 W1', ['Chongyun', 'Bennett']))).toEqual(
      []
    )
  })

  it('calls them for 2.1 s after the field’s last tick too', () => {
    const bladesAt = (wait: number) =>
      blades(play(`Chongyun E W${wait}f N1 W2`, ['Chongyun', 'Xianyun'])).length
    // (the last tick is at 636: the N1 lands at 761, then at 763)
    expect(bladesAt(700)).toBe(1)
    expect(bladesAt(702)).toBe(0)
  })

  it('Grand Accord’s Skill DMG window follows the field; C6 (Accord): CRIT DMG 12 s from E and Q', () => {
    const sim = play('Chongyun E Q W1', ['Chongyun', 'Xianyun'], {
      cons: { Chongyun: 6 },
    })
    const windows = (path: string) =>
      sim.buffWindows
        .filter((w) => w.path.join('.') === path)
        .map((w) => [w.start, w.end - w.start])
    expect(windows('Chongyun.fieldActive')).toEqual([[36, 600]])
    const q = sim.actions.find((a) => a.text === 'Q')!
    expect(windows('Chongyun.c6AfterCast')).toEqual([
      [0, 720],
      [q.start, 720],
    ])
  })
})

describe('Ganyu Ice Lotus particles', () => {
  it('2 at the Lotus’s first hit and 2 at its explosion, all 4 at the first once Enlightened (game files: IceBreaker_Dummy and _Dummy_EndBoom drops; kqmsim skill.go)', () => {
    const sim = play('Ganyu E W400f', ['Ganyu'])
    expect(
      sim.hits
        .filter((h) => h.path[1] === 'turretParticles')
        .map((h) => [h.t, h.path[2]])
    ).toEqual(
      betaKits
        ? [[13, '4']]
        : [
            [13, '2'],
            [373, '2'],
          ]
    )
    expect(hitFrames(sim, 'Ice Lotus explosion')).toEqual([373])
  })
})

describe('Shenhe plunge', () => {
  it('is not modelled and says so (gcsim has none)', () => {
    const sim = play('Shenhe P', ['Shenhe'])
    expect(sim.notes.join(' ')).toMatch(
      /Shenhe: plunging attacks are not modelled/
    )
    expect(sim.hits.filter((h) => h.tag === 'plunge')).toEqual([])
  })
})

describe('Chongyun and Heizou plunges after Xianyun’s airborne jump', () => {
  it('start the high plunge at the jump’s 8th frame, not its low-plunge cancel at 4 (template stam.go)', () => {
    for (const key of ['Chongyun', 'ShikanoinHeizou'] as const) {
      const sim = play(`Xianyun Q -> ${key} J P W1`, ['Xianyun', key])
      const jump = sim.actions.find(
        (a) => a.characterKey === key && a.text === 'J'
      )!
      const plunge = sim.hits.find(
        (h) => h.characterKey === key && h.path[0] === 'plunging'
      )!
      expect(plunge.t - jump.start).toBe(8 + 47)
    }
  })
})
