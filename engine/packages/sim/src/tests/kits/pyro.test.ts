/**
 * Pyro characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { airbornePlunge } from '../../kits/common'
import { emilieCollateralChance } from '../../kits/Emilie'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { rotationSpans } from '../../rotationSpans'
import { simulateRotation } from '../../simulate'
import type { RotationReactions } from '../../simulationTypes'
import type { KitModel, RotationCalculation, SimGear } from '../../types'
import { type Cons, hitFrames, hitsOf, play } from '../kit'

describe("Arlecchino's Charged Attack cancelled before it hits (a player request)", () => {
  const names = (keys: CharacterKey[]) =>
    keys.map((characterKey) => ({ characterKey, name: characterKey }))

  function run(text: string, constellation = 0) {
    const members: CharacterKey[] = ['Arlecchino']
    return simulateRotation({
      rotation: parseRotation(text, names(members)),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: { Arlecchino: constellation },
      repeats: 1,
      keep: 'all',
    })
  }

  it('reads "CA[cancel] D" and gcsim\'s "CA[early_cancel=1] J"', () => {
    for (const text of [
      'Arlecchino E CA[cancel] D N5',
      'Arlecchino E CA[early_cancel=1] J N5',
    ]) {
      const parsed = parseRotation(text, names(['Arlecchino']))
      expect(parsed.warnings).toEqual([])
      expect(parsed.steps[0].actions[1]).toMatchObject({
        kind: 'charged',
        cancel: true,
      })
    }
  })

  it('needs a dash or jump to cancel it, and is Arlecchino’s only (otherwise a plain Charged Attack)', () => {
    const alone = parseRotation(
      'Arlecchino E CA[cancel] N5',
      names(['Arlecchino'])
    )
    expect(alone.steps[0].actions[1].cancel).toBeUndefined()
    expect(alone.warnings[0]).toContain('a dash or jump cancels it')
    const other = parseRotation('Bennett CA[cancel] D', names(['Bennett']))
    expect(other.steps[0].actions[0].cancel).toBeUndefined()
    expect(other.warnings[0]).toContain("only Arlecchino's")
  })

  it('is an action in the writer, written with a space before its dash too', () => {
    const text = 'Arlecchino E CA[cancel] D N5'
    const word = rotationSpans(text, names(['Arlecchino'])).find(
      (s) => text.slice(s.from, s.to) === 'CA[cancel]'
    )
    expect(word?.kind).toBe('action')
  })

  it('absorbs the directive without the attack’s hit, and the dash comes 13 frames in (gcsim)', () => {
    const sim = run('Arlecchino E W6 CA[cancel] D N1')
    expect(sim.hits.some((h) => h.label === 'Charged Attack')).toBe(false)
    expect(
      sim.hits.some((h) => h.path.join('.') === '_marker.bondOfLife.gain')
    ).toBe(true)
    const ca = sim.actions.find((a) => a.text === 'CA[cancel]')!
    const dash = sim.actions.find((a) => a.text === 'D')!
    expect(dash.start - ca.start).toBe(13)
    // (the directive, upgraded by A1 after 5 s, gives 130%: the first Normal Attack is Pyro)
    const n1 = sim.hits.find((h) => h.label === 'N1')!
    expect(n1.element).toBe('pyro')
    expect(
      sim.buffWindows.find(
        (w) => w.path[1] === 'bondPercent' && w.start === n1.t
      )?.value
    ).toBe('130')
  })

  it('at C2 still sets off Balemoon Bloodfire, before the next Normal Attack', () => {
    const sim = run('Arlecchino E CA[cancel] D N1 W1', 2)
    const bloodfire = sim.hits.filter(
      (h) => h.label === 'Balemoon Bloodfire (C2)'
    )
    expect(bloodfire).toHaveLength(1)
    const ca = sim.actions.find((a) => a.text === 'CA[cancel]')!
    expect(bloodfire[0].t - ca.start).toBe(13)
    expect(bloodfire[0].t).toBeLessThan(
      sim.hits.find((h) => h.label === 'N1')!.t
    )
  })

  it('left to hit, its Bloodfire lands 50 frames of her clock after the pickup, behind that hit', () => {
    const sim = run('Arlecchino E W6 CA W2', 2)
    const ca = sim.actions.find((a) => a.text === 'CA')!
    const at = (label: string) =>
      sim.hits.filter((h) => h.label === label).map((h) => h.t - ca.start)
    expect(at('Charged Attack')).toEqual([37])
    // (12 to the pickup, 50 more, 5 of the hit's own pause)
    expect(at('Balemoon Bloodfire (C2)')).toEqual([67])
  })
})

describe('Bennett', () => {
  const play = (
    text: string,
    members: CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>> = {}
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      repeats: 1,
      keep: 'all',
    })

  it('holds Passion Overload at Charge Level 1 (gcsim hold=1): two strikes on his clock', () => {
    const sim = play('Bennett hE W2', ['Bennett'])
    expect(
      sim.hits
        .filter((h) => h.characterKey === 'Bennett' && h.tag === 'skill')
        .map((h) => [h.path.join('.'), h.t])
    ).toEqual([
      ['skill.hold1_1', 45],
      ['skill.hold1_2', 66],
    ])
    // the earliest cancel (dash, 65) plus both strikes' hitlag
    expect(sim.waits?.[0].start).toBe(83)
  })

  it('halves the press cooldown only while the field buff is on him (A4)', () => {
    const sim = play('Bennett Q E N1 E W1', ['Bennett'])
    const presses = sim.actions.filter((a) => a.text === 'E')
    // 300 × 0.8 × 0.5 = 120 frames from the cooldown start (14 frames in)
    expect(presses[1].start - presses[0].start).toBeLessThanOrEqual(14 + 120)
  })
})

describe('Chevreuse', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('C6: each heal adds a stack with its own 8 s, up to 3 (gcsim cons.go: one mod per heal)', () => {
    const sim = run(
      'Chevreuse E -> Xiangling N3 N3 N3 N3 N3 N3',
      ['Chevreuse', 'Xiangling'],
      { Chevreuse: 6 }
    )
    const stacks = new Set(
      rotationAttacks(sim).Xiangling!.flatMap(
        (a) =>
          a.states
            ?.filter((s) => s.path[1] === 'c6AfterHealStacks')
            .map((s) => s.value) ?? []
      )
    )
    expect([...stacks].sort()).toEqual(['1', '2', '3'])
  })
})

describe('Diluc kit', () => {
  /** Plays a rotation once (every member at `cons`) and keeps everything */
  const playOnce = (text: string, members: CharacterKey[], cons: number) =>
    play(text, members, { cons })

  /** Frames of the hits with a given label */

  it("lands Dawn's ticks only where the phoenix's path reaches the target", () => {
    const sim = playOnce('Diluc Q W5', ['Diluc'], 0)
    expect(hitFrames(sim, 'Dawn (slash)')).toEqual([101])
    // (the default target: 2.4 m away, radius 2)
    expect(hitFrames(sim, 'Dawn (DoT)')).toEqual([112, 124, 136, 148])
    expect(hitFrames(sim, 'Dawn (explosion)')).toEqual([])
  })
  it("plays Xianyun-assisted high and low plunges with gcsim's frames and collision", () => {
    const sim = playOnce(
      'Xianyun E P Q -> Diluc D J HP[collision=0.5] D J LP',
      ['Xianyun', 'Diluc'],
      0
    )
    const [jump1, jump2] = sim.actions
      .filter((a) => a.characterKey === 'Diluc' && a.text === 'J')
      .map((a) => a.start)
    const diluc = sim.hits.filter((h) => h.characterKey === 'Diluc')
    const plunges = diluc.filter((h) => h.tag === 'plunge')
    // the high plunge leaves the airborne jump at 8 frames (4 for the low one)
    expect(plunges.map((h) => [h.label, h.t, h.weight ?? 1])).toEqual([
      ['Plunge Collision', jump1 + 8 + 30, 0.5],
      ['High Plunge', jump1 + 8 + 40, 1],
      ['Low Plunge', jump2 + 4 + 36, 1],
    ])
    expect(plunges.map((h) => h.path.join('.'))).toEqual([
      'plunging.dmg',
      'plunging.high',
      'plunging.low',
    ])
    expect(plunges[0].applies).toBeFalsy()
    // the next dash after the high plunge: at its hitmark
    const dash2 = sim.actions.filter(
      (a) => a.characterKey === 'Diluc' && a.text === 'D'
    )[1].start
    expect(dash2).toBe(jump1 + 8 + 40)
    expect(sim.notes.join(' ')).not.toContain('not modelled')
  })
  it('C6: Searing Onslaught does not interrupt the normal combo', () => {
    const sim = playOnce('Diluc N1 E N1 W1', ['Diluc'], 6)
    expect(
      sim.hits.filter((h) => h.tag === 'normal').map((h) => h.path[1])
    ).toEqual(['0', '1'])
  })
})

describe('Durin', () => {
  const none: RotationReactions = { onHit() {} }
  const run = (
    text: string,
    cons: number,
    reactions: RotationReactions = none
  ) => {
    const members: CharacterKey[] = ['Durin', 'Bennett']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Durin: 'pyro', Bennett: 'pyro' },
      constellations: { Durin: cons },
      repeats: 1,
      keep: 'all',
      reactions,
    })
  }
  const c1 = (sim: ReturnType<typeof run>, key: CharacterKey) =>
    sim.hits.filter(
      (h) =>
        h.characterKey === key &&
        h.states?.some((s) => s.path.join('.') === 'Durin.c1Stacks')
    )

  it('C1 (Dark): his Burst DMG spends 2 of his 20 stacks per hit, from the first strike', () => {
    const sim = run('Durin E N1 Q W25', 1)
    const covered = c1(sim, 'Durin')
    expect(covered).toHaveLength(10)
    expect(covered[0].label).toBe('As the Stars Smolder')
  })

  it('C1 (White): the other active member’s attacks spend their own stacks', () => {
    const sim = run('Durin Q -> Bennett N5 N5 N5 N5 N5 E', 1)
    expect(c1(sim, 'Durin')).toHaveLength(0)
    // 20 stacks for Bennett's 26 normal and skill hits
    expect(c1(sim, 'Bennett')).toHaveLength(20)
    // C4: 30% of the consumptions spend nothing
    const c4 = run('Durin Q -> Bennett N5 N5 N5 N5 N5 E', 4)
    expect(c1(c4, 'Bennett').length).toBeGreaterThan(20)
  })

  it('C2: a Vaporize in either form buffs Pyro and Hydro DMG', () => {
    // a Vaporize at the first Dragon of Dark Decay hit
    const vaporize = (): RotationReactions => {
      let fired = false
      return {
        onHit(ctx, hit) {
          if (fired || hit.label !== 'Dragon of Dark Decay') return
          fired = true
          ctx.hit(0, {
            characterKey: 'Bennett',
            path: ['_reaction', 'vaporize'],
            tag: 'other',
            element: 'pyro',
            label: 'vaporize',
          })
        },
      }
    }
    const windows = (cons: number) =>
      run('Durin E N1 Q W25', cons, vaporize()).buffWindows.filter(
        (w) => w.value && ['c2Hydro', 'c2AfterBurst'].includes(w.path[1])
      )
    expect(windows(1)).toHaveLength(0)
    expect(windows(2).map((w) => w.end - w.start)).toEqual([360, 360])
  })
})

describe('Gaming: Suanni Man Chai (gcsim man_chai_delay)', () => {
  const plunges = (text: string, calculate?: RotationCalculation) =>
    hitFrames(
      play(text, ['Gaming', 'Bennett'], calculate ? { calculate } : {}),
      'Plunging Attack: Charmed Cloudstrider'
    )
  /** Wushou Stance: from 36 frames into the Burst, 12 s */
  const inStance = (frames: number[]) => frames.filter((t) => t <= 36 + 720)
  /** 20000 Max HP and no other stats: his HP is tracked */
  const calculate: RotationCalculation = (_k, path) =>
    path.join('.') === 'total.hp' ? 20000 : 0

  it('comes back 92 frames after an E-plunge hits by default: 5 plunges in Wushou Stance', () => {
    const at = plunges('Gaming Q 10[E P]')
    expect(inStance(at)).toHaveLength(5)
    // (the second plunge waits for Man Chai, sent 1 frame after the first hit)
    expect(at[2] - at[1]).toBe(148)
  })

  it('comes back sooner with [man_chai_delay=N], fitting more plunges', () => {
    const at = plunges('Gaming Q[man_chai_delay=40] 10[E P[man_chai_delay=40]]')
    expect(inStance(at)).toHaveLength(9)
    expect(at[1] - at[0]).toBe(75)
  })

  it('only while his HP is above 50%: each plunge costs 15%', () => {
    const at = plunges(
      'Gaming Q[man_chai_delay=40] 10[E P[man_chai_delay=40]]',
      calculate
    )
    expect(inStance(at)).toHaveLength(8)
  })

  it('reads the setting only on Gaming’s Burst and plunges', () => {
    const names = (keys: CharacterKey[]) =>
      keys.map((characterKey) => ({ characterKey, name: characterKey }))
    const read = (text: string, keys: CharacterKey[]) =>
      parseRotation(text, names(keys))
    const ok = read('Gaming Q[man_chai_delay=40] E P[man_chai_delay=36]', [
      'Gaming',
    ])
    expect(ok.warnings).toEqual([])
    expect(ok.steps[0].actions.map((a) => a.manChaiDelay)).toEqual([
      40,
      undefined,
      36,
    ])
    expect(read('Bennett Q[man_chai_delay=40]', ['Bennett']).warnings).toEqual([
      'Bennett: "Q[man_chai_delay=40]": only Gaming\'s Burst and E-plunge send Suanni Man Chai (played without it)',
    ])
    expect(
      read('Gaming E[man_chai_delay=40]', ['Gaming']).warnings
    ).toHaveLength(1)
    expect(
      read('Gaming Q[man_chai_delay=0]', ['Gaming']).warnings
    ).toHaveLength(1)
  })
})

describe('Hu Tao', () => {
  const play = (text: string) => {
    const members: CharacterKey[] = ['HuTao', 'Xingqiu']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { HuTao: 'pyro', Xingqiu: 'hydro' },
      repeats: 1,
      keep: 'all',
    })
  }

  /** The frame A1 (Flutter By) starts: when Paramita Papilio ends by itself */
  const a1Start = (sim: ReturnType<typeof play>) =>
    sim.buffWindows.find((w) => w.path.join('.') === 'HuTao.FlutterBy')?.start

  it('takes back the 1.8 s Paramita extension when a charged attack ends', () => {
    const plain = play('HuTao E W12')
    const slid = play('HuTao E N2 CA N2 CA N2 CA W12')
    expect(a1Start(plain)! - plain.actions[0].start).toBe(554)
    // (her hitlag still extends the stance, as in gcsim)
    const hitlag = slid.hits
      .filter((h) => h.characterKey === 'HuTao' && h.path[0] === '_marker')
      .reduce((sum, h) => sum + (h.animationPause ?? 0), 0)
    expect(hitlag).toBeGreaterThan(0)
    expect(a1Start(slid)! - slid.actions[0].start).toBe(554 + hitlag)
  })

  it('keeps the extension into her burst (Paramita slide)', () => {
    const sim = play('HuTao E W7.8 N1 CA Q W6')
    const end = a1Start(sim)! - sim.actions[0].start
    // the stance would have ended at 554: the slide carries it past the burst's hit
    const burst = sim.hits.find((h) => h.label.startsWith('Spirit Soother'))!
    expect(end).toBeGreaterThan(554)
    expect(
      rotationAttacks(sim)
        .HuTao!.find((a) => a.path[0] === 'burst')!
        .states?.some(
          (s) => s.path[1] === 'GuideToAfterlifeVoyage' && s.value === 'on'
        )
    ).toBe(true)
    expect(burst.t - sim.actions[0].start).toBeLessThan(end + 66)
  })
})

describe('Hu Tao Enlightened (7.4 beta)', () => {
  /** 20000 Max HP: her HP tracked */
  const calculate: RotationCalculation = (_k, path) =>
    path.join('.') === 'total.hp' ? 20000 : path[0] === 'total' ? 0 : 3000
  const run = (
    text: string,
    members: CharacterKey[],
    cons = 0,
    startHp?: number
  ) =>
    play(text, members, {
      cons: { HuTao: cons },
      calculate,
      ...(startHp !== undefined && { startHp: { HuTao: startHp } }),
    })
  const windows = (sim: ReturnType<typeof play>, cond: string) =>
    sim.buffWindows
      .filter(
        (w) =>
          w.path.join('.') === `HuTao.${cond}` && w.value && w.end > w.start
      )
      .map((w) => [w.start, w.end])
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    cond: string
  ) => hit.states?.find((s) => s.path.join('.') === `HuTao.${cond}`)?.value

  it('A1: the Enlightened members get CRIT Rate while Paramita Papilio is up', () => {
    const sim = run('HuTao E W12', ['HuTao', 'Yelan'])
    expect(windows(sim, 'a1Papilio')).toEqual([[0, 554]])
    expect(windows(sim, 'FlutterBy')).toEqual([[554, 554 + 480]])
  })

  it('A4: 33% at 75% HP or less, 44% at 50% or less', () => {
    // each Skill drains 30% of her current HP: 90% → 63% → 44.1%
    const sim = run('HuTao E W17 E W1', ['HuTao', 'Yelan'], 0, 0.9)
    const second = sim.actions.filter((a) => a.text === 'E')[1].start
    expect(windows(sim, 'a4Below75')).toEqual([[0, second]])
    expect(windows(sim, 'SanguineRouge')).toEqual([
      [second, Number.MAX_SAFE_INTEGER],
    ])
    expect(
      windows(run('HuTao W1', ['HuTao', 'Yelan'], 0, 0.5), 'SanguineRouge')
    ).toEqual([[0, Number.MAX_SAFE_INTEGER]])
  })

  it('C1 Accord: Normal Attacks in the stance stack Umbra Papilionis (3 at most) for the next charged attack, up to its 3rd charged attack', () => {
    const charged = (text: string) =>
      run(text, ['HuTao', 'Yelan'], 1)
        .hits.filter((h) => h.path.join('.') === 'charged.dmg')
        .map((h) => state(h, 'c1Umbra') ?? '')
    expect(charged('HuTao E N2 CA N1 CA W1')).toEqual(['2', '1'])
    expect(charged('HuTao E N3 N3 CA W1')).toEqual(['3'])
    expect(charged('HuTao E N1 CA N1 CA N1 CA N1 CA W1')).toEqual([
      '1',
      '1',
      '1',
      '',
    ])
    // no Accord without a Profound Yin character
    expect(
      run('HuTao E N2 CA W1', ['HuTao', 'Xingqiu'], 1)
        .hits.filter((h) => h.path.join('.') === 'charged.dmg')
        .map((h) => state(h, 'c1Umbra') ?? '')
    ).toEqual([''])
  })

  it('C2 Accord: her Normal Attacks in the stance apply Blood Blossom, and hit harder on it', () => {
    const sim = run('HuTao E N1 N1 W5', ['HuTao', 'Yelan'], 2)
    expect(hitFrames(sim, 'Blood Blossom').length).toBeGreaterThan(0)
    const normals = sim.hits.filter(
      (h) => h.characterKey === 'HuTao' && h.path[0] === 'normal'
    )
    expect(normals.map((h) => state(h, 'c2BloodBlossom'))).toEqual(['', 'on'])
    expect(
      hitFrames(
        run('HuTao E N1 N1 W5', ['HuTao', 'Xingqiu'], 2),
        'Blood Blossom'
      )
    ).toEqual([])
  })

  it('C6 Accord: triggers as her HP drops to 50% (not 25%)', () => {
    const c6 = (members: CharacterKey[]) =>
      windows(run('HuTao E W1', members, 6, 0.6), 'ButterflysEmbrace')
    expect(c6(['HuTao', 'Yelan'])).toHaveLength(1)
    expect(c6(['HuTao', 'Xingqiu'])).toEqual([])
  })

  it('Accord: the burst heals 200% on a single opponent, half of it 0.5 s after its hit', () => {
    const heals = (members: CharacterKey[]) =>
      run('HuTao Q W1', members)
        .hits.filter((h) => h.path[0] === '_heal')
        .map((h) => [h.t, h.path.join('.')])
    expect(heals(['HuTao', 'Yelan'])).toEqual([
      [66, '_heal.burst.regen'],
      [96, '_heal.burst.regen'],
    ])
    expect(heals(['HuTao', 'Xingqiu'])).toEqual([[66, '_heal.burst.regen']])
  })
})

describe('Klee', () => {
  const run = (
    text: string,
    extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
  ) => {
    const members: CharacterKey[] = extra.members ?? ['Klee']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Klee: 'pyro', Venti: 'anemo' },
      repeats: 1,
      keep: 'all',
      random: () => 0.1,
      ...extra,
    })
  }
  const charges = (sim: ReturnType<typeof run>) =>
    sim.hits.filter((h) => h.tag === 'charged').map((h) => h.path[0])

  it('holds three guaranteed Sparks and consumes one per charge instead of replacing the stack', () => {
    expect(charges(run('Klee E E Q CA CA CA CA W2'))).toEqual([
      'passive1',
      'passive1',
      'passive1',
      'charged',
    ])
  })

  it('starts the five-second gain cooldown only on success', () => {
    const draws = [0.1, 0.9]
    const random = vi.fn(() => draws.shift() ?? 0.1)
    expect(charges(run('Klee N1 CA N1 CA W2', { random }))).toEqual([
      'charged',
      'passive1',
    ])
    expect(random).toHaveBeenCalledTimes(2)
  })

  it('blocks further successful gains until the five-second cooldown expires', () => {
    const random = vi.fn(() => 0.9)
    expect(charges(run('Klee N1 CA N1 CA W5 N1 CA W2', { random }))).toEqual([
      'passive1',
      'charged',
      'passive1',
    ])
    expect(random).toHaveBeenCalledTimes(2)
  })

  it('allows Dumpty bounces to gain a Spark but does not roll A1 for mines', () => {
    const random = vi.fn(() => 0.9)
    expect(charges(run('Klee E W4 CA CA CA W2', { random }))).toEqual([
      'passive1',
      'passive1',
      'charged',
    ])
    expect(random).toHaveBeenCalledTimes(1)
  })

  it('does not refresh the thirty-second expiry when a guaranteed gain meets the stack cap', () => {
    expect(charges(run('Klee E E Q Q W16 CA W2'))).toEqual(['charged'])
  })

  it('queues the N3 coordinated charge only when a Spark exists at the normal’s start', () => {
    const extra = { members: ['Klee', 'Venti'] as CharacterKey[] }
    expect(charges(run('Klee N3 W2', extra))).toEqual([])
    const sim = run('Klee N3 W2', { ...extra, random: () => 0.9 })
    const coordinated = sim.hits.filter((h) =>
      h.label.endsWith('(Coordinated)')
    )
    expect(coordinated).toHaveLength(1)
    expect(coordinated[0].t).toBe(90)
    expect(coordinated[0].statSnapshots?.every((s) => s.t === 80)).toBe(true)
  })

  it('keeps the pace of a string that goes on after a dash in the burst', () => {
    const gaps = (text: string) => {
      const sim = run(text, { members: ['Klee', 'Venti'] })
      const [second, third] = ['N2', 'N3'].map(
        (label) => sim.hits.find((h) => h.label === label)!.t
      )
      return third - second
    }
    expect(gaps('Klee Q N3 W1')).toBe(40)
    expect(gaps('Klee Q N1 D N2 W1')).toBe(40)
  })

  it('emits real burst instances rather than fractional hits', () => {
    for (const [draw, expected] of [
      [0.1, 30],
      [0.9, 18],
    ] as const) {
      const sim = run('Klee Q W14', { random: () => draw })
      const hits = sim.hits.filter((h) => h.tag === 'burst')
      expect(hits).toHaveLength(expected)
      expect(hits.every((h) => (h.weight ?? 1) === 1)).toBe(true)
    }
  })

  it('recharges Jumpy Dumpty sequentially from each release', () => {
    const sim = run('Klee E E E E W1')
    expect(
      sim.actions.filter((a) => a.text === 'E').map((a) => a.start)
    ).toEqual([0, 68, 1233, 2433])
  })

  it('captures Dumpty and its mines at cast rather than receiving later field buffs', () => {
    const sim = run('Klee E W5')
    const hits = sim.hits.filter((h) => h.tag === 'skill')
    expect(hits).toHaveLength(3)
    expect(
      hits.every((h) =>
        h.statSnapshots?.every((s) => s.t === 0 && s.onField === 'Klee')
      )
    ).toBe(true)
    expect(
      hits.every((h) => h.statSnapshots?.some((s) => s.stat === 'atk'))
    ).toBe(true)
  })

  it('resolves Nicole’s zero-delay swap passive before E creates a new Grace buff', () => {
    const sim = run('Klee W1 -> Nicole E Q W1', {
      members: ['Klee', 'Nicole'],
      elements: { Klee: 'pyro', Nicole: 'pyro' },
      kits: { Klee: kitModels.Klee, Nicole: kitModels.Nicole },
    })
    const attack = rotationAttacks(sim).Nicole!.find(
      (a) => a.path[0] === 'skill'
    )!
    const captured = attack.statSnapshots!.find(
      (s) => s.characterKey === 'Nicole'
    )!
    expect(
      captured.states.find((s) => s.path[1] === 'a1GuidanceActive')?.value
    ).toBe('')
    expect(
      captured.states.find((s) => s.path[1] === 'a4NicoleGuidance')?.value
    ).toBe('')
  })
})

describe('Lyney kit', () => {
  function playOnce(
    text: string,
    members: CharacterKey[],
    gear: Partial<Record<CharacterKey, SimGear>>,
    calculate?: RotationCalculation
  ) {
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
      gear,
      repeats: 1,
      keep: 'all',
      calculate,
    })
  }

  it("gets Prototype Crescent's Unreturning only from a CA[weakspot] hit", () => {
    const sim = playOnce('Lyney CA CA[weakspot] CA W1', ['Lyney'], {
      Lyney: { sets: {}, weapon: 'PrototypeCrescent', refinement: 5 },
    })
    const arrows = sim.hits.filter(
      (h) => h.label === 'Fully-Charged Aimed Shot (Prop Arrow)'
    )
    expect(arrows.map((h) => [h.t, !!h.weakspot])).toEqual([
      [113, false],
      [224, true],
      [335, false],
    ])
    const windows = sim.buffWindows.filter(
      (w) =>
        w.path[0] === 'PrototypeCrescent' &&
        w.path[1] === 'Unreturning' &&
        w.value === 'on' &&
        w.end > w.start
    )
    expect(windows.length).toBeGreaterThan(0)
    expect(Math.min(...windows.map((w) => w.start))).toBeGreaterThanOrEqual(224)
  })
  it("stacks Marechaussee Hunter from his Prop Arrows' tracked HP drain", () => {
    const sim = playOnce(
      'Lyney 3[CA]',
      ['Lyney'],
      { Lyney: { sets: { MarechausseeHunter: 4 } } },
      (_k, path) =>
        path.join('.') === 'total.hp' ? 20000 : path[0] === 'total' ? 0 : 3000
    )
    const stacks = sim.buffWindows
      .filter((w) => w.path[0] === 'MarechausseeHunter')
      .map((w) => w.value)
    // (the first two drain 20% each; the third finds him at 60%)
    expect(stacks).toEqual(['1', '2'])
  })
})

describe('Nicole (gcsim frames and constellations)', () => {
  const members: CharacterKey[] = ['Nicole', 'Bennett', 'Mona']
  const run = (text: string, constellation = 0) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Nicole: 'pyro', Bennett: 'pyro', Mona: 'hydro' },
      constellations: { Nicole: constellation },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })

  it('puts the 7-frame windup on the N1 that restarts a written string', () => {
    const sim = run('Nicole N4 W1')
    // N1 10, N2 18+8, N3 40+38, then N1 again 92 + 10 + 7
    expect(sim.hits.filter((h) => h.tag === 'normal').map((h) => h.t)).toEqual([
      10, 26, 78, 109,
    ])
  })

  it('C4: an upgrade grants Pathfinder for 8 of the member’s hits, including the one that upgraded her', () => {
    const sim = run('Nicole E N3 N3 N3 W1', 4)
    const pathfinder = sim.countedBuffs.find(
      (b) => b.path[1] === 'c4Pathfinder'
    )!
    const covered = [...pathfinder.hits].map((i) => sim.hits[i])
    expect(covered).toHaveLength(8)
    expect(covered[0].label).toBe('Revelation: Uncreated Light')
    expect(covered.every((h) => h.characterKey === 'Nicole')).toBe(true)
  })

  it('A1: a Hexerei member’s Guidance ends as they leave the field, the next member waits 3 s on it', () => {
    const sim = run('Nicole E -> Mona N1 -> Bennett N1 W4')
    const guidance = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'Nicole.a1GuidanceActive' && w.value
    )
    const mona = sim.hits.find((h) => h.characterKey === 'Mona')!
    const bennett = sim.hits.find((h) => h.characterKey === 'Bennett')!
    const at = (t: number) => guidance.some((w) => w.start <= t && t < w.end)
    expect(at(mona.t)).toBe(true)
    expect(at(bennett.t)).toBe(false)
    expect(at(bennett.t + 200)).toBe(true)
    expect(
      rotationAttacks(sim)
        .Bennett!.flatMap((a) => a.states ?? [])
        .some((s) => s.path[1] === 'a1GuidanceActive' && s.value)
    ).toBe(false)
  })

  it('C6: her upgrade gives every member A1’s Guidance at once, for the rest of the skill’s buff', () => {
    const guidance = (sim: ReturnType<typeof run>) =>
      sim.buffWindows.filter(
        (w) => w.path.join('.') === 'Nicole.a1GuidanceActive' && w.value
      )
    const skill = (sim: ReturnType<typeof run>) =>
      sim.hits.find((h) => h.label === 'Revelation: Uncreated Light')!
    const c6 = run('Nicole E -> Bennett N1 W4', 6)
    const [window] = guidance(c6)
    expect(window.start).toBe(skill(c6).t)
    expect(window.end).toBe(1208)
    // before C6, a member who is not Hexerei waits 3 s on the field for it
    const c5 = run('Nicole E -> Bennett N1 W4', 5)
    expect(guidance(c5)[0].start).toBeGreaterThan(skill(c5).t + 180)
  })
})

describe('Pyro Traveler', () => {
  const run = (
    text: string,
    extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
  ) => {
    const members: CharacterKey[] = extra.members ?? ['TravelerPyro']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { TravelerPyro: 'pyro', Mona: 'hydro', Emilie: 'dendro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      ...extra,
    })
  }
  it('exposes and drains Nightsoul every six character frames, and tags every skill/burst hit', () => {
    const points: [number, boolean, number][] = []
    const original = kitModels.TravelerPyro!
    const probe: KitModel = {
      ...original,
      onStart(c, s) {
        original.onStart?.(c, s)
        for (const t of [19, 24, 25, 378, 379])
          c.at(t, (at) =>
            at.at(0, (after) => {
              const ns = original.nightsoul!(after, s)
              points.push([after.now, ns.active, ns.points])
            })
          )
      },
    }
    const sim = run('TravelerPyro E W8', { kits: { TravelerPyro: probe } })
    expect(sim.warnings).toEqual([])
    expect(points[0]).toEqual([19, true, 42])
    expect(points[1]).toEqual([24, true, 42])
    expect(points[2][2]).toBeCloseTo(41.3)
    expect(points[3][1]).toBe(true)
    expect(points[4]).toEqual([379, false, 0])
    const hits = sim.hits.filter(
      (h) => !h.path[0].startsWith('_') && h.path[0] !== 'reaction'
    )
    expect(hits).toHaveLength(6)
    expect(hits.every((h) => h.nightsoul)).toBe(true)
    expect(
      run('TravelerPyro Q W1').hits.find((h) => h.tag === 'burst')?.nightsoul
    ).toBe(true)
  })
  it('carries burst points into the next blessing and uses a character-clock cap', () => {
    const sim = run('TravelerPyro Q E W14')
    // Q's first 7 points arrive before entry; all four refunds extend this blessing to 600f.
    const on = sim.buffWindows.filter(
      (w) => w.path[1] === 'c1SkillActive' && w.value === 'on'
    )
    expect(on[0].start).toBe(67)
    expect(on[0].end).toBe(667)
    expect(
      sim.hits.filter((h) => h.label === 'Blazing Threshold')
    ).toHaveLength(10)
  })
  it('allows damage reactions to trigger the held skill while ignoring Burning, Hydro Swirl and markers', () => {
    const mona: KitModel = {
      characterKey: 'Mona',
      element: 'hydro',
      source: 'test',
      act(c) {
        for (const [i, path] of [
          ['_marker', 'hitlag'],
          ['reaction', 'burning'],
          ['reaction', 'hydroSwirl'],
          ['reaction', 'electroCharged'],
        ].entries())
          c.hit(180 + i, {
            path,
            tag: 'other',
            element: 'electro',
            label: 'Probe',
          })
        return { frames: 1 }
      },
    }
    const sim = run('TravelerPyro hE -> Mona E W7', {
      members: ['TravelerPyro', 'Mona'],
      kits: { TravelerPyro: kitModels.TravelerPyro, Mona: mona },
    })
    const hits = sim.hits.filter((h) => h.label === 'Scorching Threshold')
    expect(hits[0].t).toBe(62)
    const probe = sim.hits.find((h) => h.path[1] === 'electroCharged')!
    expect(hits[1].t).toBe(probe.t + 12)
    expect(hits.every((h) => h.nightsoul)).toBe(true)
  })
  it('keeps point-drain tasks paused during Traveler’s melee hitlag', () => {
    const sim = run('TravelerPyro E N1 W8')
    const on = sim.buffWindows.find(
      (w) => w.path[1] === 'c1SkillActive' && w.value === 'on'
    )!
    expect(on.end).toBe(379 + 6)
  })
  it('models Emilie’s 0.7-second targeting mark instead of guaranteeing all nine burst hits', () => {
    expect(emilieCollateralChance(2, 2.4)).toBeCloseTo(20 / 143.75)
    expect(emilieCollateralChance(0, 100)).toBe(0)
    expect(emilieCollateralChance(30, 2.1)).toBeCloseTo(1)
    const sim = run('Emilie Q W5', { members: ['Emilie'] })
    const hits = sim.hits.filter((h) => h.label === 'Lumidouce Case (Level 3)')
    expect(hits.map((h) => h.t)).toEqual([126, 180, 234])
  })
})

describe('Pyro Traveler', () => {
  const members: CharacterKey[] = ['TravelerPyro', 'Bennett']
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { TravelerPyro: 'pyro', Bennett: 'pyro' },
      constellations: { TravelerPyro: cons },
      repeats: 1,
      keep: 'all',
    })

  const c1Ns = (hit: { states?: { path: string[]; value: string }[] }) =>
    hit.states?.find((s) => s.path.join('.') === 'TravelerPyro.c1Ns')?.value

  it('C1: the active member in their own blessing gets the extra 9%', () => {
    const sim = run('TravelerPyro E N3 -> Bennett E W1', 1)
    const own = sim.hits.filter(
      (h) => h.characterKey === 'TravelerPyro' && h.tag === 'normal'
    )
    expect(own.length).toBeGreaterThan(0)
    expect(own.every((h) => c1Ns(h) === 'on')).toBe(true)
    // Bennett has no Nightsoul's Blessing of his own
    const bennett = sim.hits.find(
      (h) => h.characterKey === 'Bennett' && !h.path[0].startsWith('_')
    )!
    expect(c1Ns(bennett)).toBe('')
  })
})

describe('Yanfei', () => {
  const play = (text: string) => {
    const members: CharacterKey[] = ['Yanfei', 'Xingqiu']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Yanfei: 'pyro', Xingqiu: 'hydro' },
      repeats: 1,
      keep: 'all',
    })
  }

  it('deals Signed Edict’s damage 32 frames in', () => {
    const sim = play('Yanfei E W2')
    expect(
      sim.hits.filter((h) => h.path.join('.') === 'skill.dmg').map((h) => h.t)
    ).toEqual([32])
  })

  it('ends Brilliance when she leaves the field', () => {
    const sim = play('Yanfei Q W1 -> Xingqiu E W5 -> Yanfei W1')
    const swap = sim.actions.find((a) => a.characterKey === 'Xingqiu')!.start
    const on = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'Yanfei.afterBurst' && w.value === 'on'
    )
    expect(on.length).toBe(1)
    expect(on[0].end).toBeLessThanOrEqual(swap)
  })
})

describe('Yoimiya kit', () => {
  it("doesn't count her Physical arrows before Niwabi Fire-Dance toward its Pyro ICD", () => {
    const applied: string[] = []
    simulateRotation({
      rotation: parseRotation('Yoimiya N1 E N5 W2', [
        { characterKey: 'Yoimiya', name: 'Yoimiya' },
      ]),
      members: ['Yoimiya'],
      elements: { Yoimiya: 'pyro' } as never,
      constellations: { Yoimiya: 0 },
      repeats: 1,
      keep: 'all',
      auraTrace: (e) => {
        if (e.characterKey === 'Yoimiya') applied.push(e.label)
      },
    })
    // gcsim: hits 1, 4 and 7 of the Pyro string apply (N1's first arrow, N3, N5)
    expect(applied).toEqual(['N1', 'N3', 'N5'])
  })
})

describe('Amber (kqmsim internal/characters/amber)', () => {
  const frames = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)

  it('Q: Fiery Rain’s 18 waves, the first at 72 f, every 0.2, 0.4 and 0.6 s for 2 s (gcsim’s count sheet)', () => {
    expect(frames(play('Amber Q W3', ['Amber']), 'burst.dmgPerWave')).toEqual([
      72, 84, 84, 96, 96, 108, 108, 120, 132, 132, 132, 144, 156, 156, 168, 168,
      180, 180,
    ])
  })

  it('E: Baron Bunny lands at 45 f and explodes 484 f later, with its particles (bunny.go)', () => {
    const sim = play('Amber E W9', ['Amber'])
    expect(frames(sim, 'skill.dmg')).toEqual([530])
    expect(frames(sim, '_marker.particles')).toEqual([530])
    expect(frames(play('Amber E W4', ['Amber']), 'skill.dmg')).toEqual([])
  })
})

describe('Hu Tao (kqmsim internal/characters/hutao)', () => {
  const huTao = (text: string) => play(text, ['HuTao', 'Xingqiu'])
  const normal = (sim: ReturnType<typeof play>) =>
    sim.hits.filter((h) => h.characterKey === 'HuTao' && h.path[0] === 'normal')
  const stance = (h: ReturnType<typeof normal>[number]) =>
    h.states?.find((s) => s.path[1] === 'GuideToAfterlifeVoyage')?.value

  it('Paramita N5 and N6 pause her as the plain string does (attack.go ppAttackHitlagHaltFrame)', () => {
    const sim = huTao('HuTao E N6 N1 W2')
    const [n5] = hitFrames(sim, 'N5')
    // kqmsim: N5 starts at 347 and hits at 362 and 375, N6 hits at 417, the next N1 starts at 468
    expect(hitFrames(sim, 'N5 (hit 2)')[0] - n5).toBe(13)
    expect(hitFrames(sim, 'N6')[0] - n5).toBe(55)
    expect(sim.actions.at(-1)!.start - n5).toBe(106)
  })

  it('decides each Normal Attack hit’s element as it lands: Physical once Paramita is over (hutao.go Snapshot)', () => {
    const sim = huTao('HuTao E W8.5 N6 W2')
    const hits = normal(sim)
    expect(hits.map((h) => h.element)).toEqual([
      'pyro',
      ...Array(6).fill('physical'),
    ])
    expect(hits.map(stance)).toEqual(['on', ...Array(6).fill('')])
    expect(hits[0].statSnapshots?.length).toBe(1)
    expect(hits[1].statSnapshots).toBeUndefined()
  })

  it('a Paramita CA after a written "N1 N1" takes the N2’s dash cancel (charge.go: the normal counter)', () => {
    const dash = (text: string) => {
      const acts = huTao(text).actions
      const ca = acts.findIndex((a) => a.text === 'CA')
      return acts[ca + 1].start - acts[ca].start
    }
    expect(dash('HuTao E N1 N1 CA D N1 W2')).toBe(4)
    expect(dash('HuTao E N2 CA D N1 W2')).toBe(4)
    expect(dash('HuTao E N1 CA D N1 W2')).toBe(1)
  })
})

describe('Yanfei (game files: Avatar_FeiyanGadgetSkill_ExtraAttack_Damage)', () => {
  it('counts a seal gained up to 6 frames before the Charged Attack’s hit, and A1 starts then', () => {
    const sim = play('Yanfei N1 CA N1 CA N1 CA W2', ['Yanfei', 'Xingqiu'])
    const charged = sim.hits.filter((h) => h.path[0] === 'charged')
    // the N1's seal lands a frame after the CA starts (kqmsim: 0, 1, 1)
    expect(charged.map((h) => h.path[1])).toEqual(['1', '1', '1'])
    const a1 = sim.buffWindows.find(
      (w) => w.path.join('.') === 'Yanfei.p1Seals' && w.value === '1'
    )!
    expect(a1.start).toBe(charged[0].t - 6)
  })
})

describe('Yanfei Enlightened (7.4 beta text)', () => {
  const verdicts = (sim: ReturnType<typeof play>) =>
    sim.hits
      .filter((h) => h.path[0] === 'charged')
      .map(
        (h) =>
          `${h.path[1]}:${h.states?.find((s) => s.path[1] === 'sealedVerdict')?.value ?? '-'}`
      )

  it('Accord: reaching the most seals gives Sealed Verdict to the next Charged Attack only', () => {
    const sim = play('Yanfei E CA N1 CA W2', ['Yanfei', 'Xianyun'])
    expect(verdicts(sim)).toEqual(['3:on', '1:'])
    // (A4's Blazing Eye with its Charged Attack: game files)
    expect(
      sim.hits
        .filter((h) => h.path[0] === 'passive2')
        .map((h) => h.states?.find((s) => s.path[1] === 'sealedVerdict')?.value)
    ).toEqual(['on', ''])
    // no Profound Yin character: no Accord, no state
    expect(verdicts(play('Yanfei E CA W2', ['Yanfei', 'Xingqiu']))).toEqual([
      '3:-',
    ])
  })

  it('C6: holding no seal, a normal attack hit gives two', () => {
    const sim = play('Yanfei N1 CA N1 N1 CA W2', ['Yanfei', 'Xingqiu'], {
      cons: { Yanfei: 6 },
    })
    expect(
      sim.hits.filter((h) => h.path[0] === 'charged').map((h) => h.path[1])
    ).toEqual(['2', '3'])
  })
})

describe('Hu Tao: Xianyun-assisted plunges', () => {
  it('plays the height written (J HP a High Plunge), Pyro in Paramita Papilio, with kqmsim hitmarks', () => {
    const sim = play(
      'Xianyun E P Q -> HuTao J HP D J LP E J HP[collision=0.5] D J LP',
      ['Xianyun', 'HuTao'],
      { cons: 0 }
    )
    const jumps = sim.actions
      .filter((a) => a.characterKey === 'HuTao' && a.text === 'J')
      .map((a) => a.start)
    const plunges = sim.hits.filter(
      (h) => h.characterKey === 'HuTao' && h.tag === 'plunge'
    )
    expect(
      plunges.map((h) => [h.label, h.path.join('.'), h.element, h.weight ?? 1])
    ).toEqual([
      ['High Plunge', 'plunging.high', 'physical', 1],
      ['Low Plunge', 'plunging.low', 'physical', 1],
      ['Plunge Collision (Paramita Papilio)', 'plunging.dmg', 'pyro', 0.5],
      ['High Plunge (Paramita Papilio)', 'plunging.high', 'pyro', 1],
      ['Low Plunge (Paramita Papilio)', 'plunging.low', 'pyro', 1],
    ])
    // (a high plunge leaves the airborne jump at its own, later frame)
    const high = airbornePlunge('polearm', 'high')
    const low = airbornePlunge('polearm', 'low')
    expect(plunges.map((h) => h.t)).toEqual([
      jumps[0] + high + 45,
      jumps[1] + low + 44,
      jumps[2] + high + 39,
      jumps[2] + high + 46,
      jumps[3] + low + 45,
    ])
    expect(sim.notes.join(' ')).not.toContain('not modelled')
  })
})

describe('Lyney: the two element counters of his strikes', () => {
  it('a hat blown up by his Skill and one by its timer both apply Pyro, though 7 frames apart', () => {
    const sim = play('Lyney CA CA E W2', ['Lyney'], { innateAura: 'hydro' })
    const strikes = hitsOf(sim, 'Lyney', 'charged.pyrotechnic').map((h) => h.t)
    expect(strikes).toHaveLength(2)
    expect(strikes[1] - strikes[0]).toBeLessThan(60)
    const vaporized = sim.hits
      .filter((h) => h.path.join('.') === '_reaction.vaporize')
      .map((h) => h.t)
    expect(vaporized).toEqual(expect.arrayContaining(strikes))
  })
})

describe('Mavuika’s Flamestrider', () => {
  const run = (text: string) => {
    const sim = play(text, ['Mavuika'])
    const starts = sim.actions.map((a) => a.start)
    const at = (path: string) =>
      hitsOf(sim, 'Mavuika', path).map((h) => h.t - starts[1])
    return {
      sim,
      starts,
      turns: at('skill.chargedCyclicDmg'),
      finisher: at('skill.chargedFinalDmg'),
    }
  }

  it.each([
    ['CF', 1, 85],
    ['C2F', 2, 107],
    ['C3F', 3, 175],
    ['C4F', 4, 191],
  ])('%s: %i turns 42 frames apart, the finisher at %i', (text, turns, at) => {
    const spin = run(`Mavuika hE ${text} W1`)
    expect(spin.turns).toEqual(
      Array.from({ length: turns }, (_, i) => 19 + 42 * i)
    )
    expect(spin.finisher).toEqual([at])
  })

  it('a third dash in a row waits, on the bike too', () => {
    const dashes = (text: string) => {
      const { actions } = play(text, ['Mavuika'])
      return actions.filter((a) => a.text === 'D').map((a) => a.start)
    }
    const [, second, third] = dashes('Mavuika hE D D D W1')
    expect(third - second).toBe(90)
    const spins = dashes('Mavuika hE CF D CF D CF D CF W1')
    expect(spins[2] - spins[1]).toBeGreaterThanOrEqual(90)
    expect(spins[1] - spins[0]).toBe(spins[2] - spins[1])
  })
})
