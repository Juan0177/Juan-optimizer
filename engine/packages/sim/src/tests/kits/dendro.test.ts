/**
 * Dendro characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import { type Cons, play } from '../kit'

describe('Alhaitham Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it('Alhaitham C2 counts up to 4 Debate stacks', () => {
    const sim = run('Alhaitham E N3 CA W1', ['Alhaitham'], { Alhaitham: 2 })
    const stacks = sim.buffWindows.filter((w) => w.path[1] === 'debateStacks')
    expect(stacks.length).toBeGreaterThanOrEqual(3)
    expect(stacks.every((w) => w.max === 4)).toBe(true)
  })

  it('Alhaitham C1 cuts the Skill cooldown by 1.2 s per Projection Attack (1 s ICD)', () => {
    const second = (cons: number) =>
      run('Alhaitham E N3 CA N3 CA N3 CA N3 CA E W1', ['Alhaitham'], {
        Alhaitham: cons,
      }).actions.filter((a) => a.text === 'E')[1].start
    expect(second(1)).toBeLessThan(second(0))
  })

  it("Alhaitham's infusion is decided when each hit lands (a mirror made mid-string counts)", () => {
    const sim = run('Alhaitham Q N4 N4 CA W1', ['Alhaitham'])
    const physical = sim.hits.filter(
      (h) =>
        h.tag !== 'other' &&
        h.characterKey === 'Alhaitham' &&
        h.element === 'physical'
    )
    const dendro = sim.hits.filter(
      (h) =>
        (h.tag === 'normal' || h.tag === 'charged') && h.element === 'dendro'
    )
    // the burst's mirrors arrive 184 frames in, on his clock
    expect(physical.length).toBeGreaterThan(0)
    expect(dendro.length).toBeGreaterThan(0)
    expect(Math.max(...physical.map((h) => h.t))).toBeLessThan(
      Math.min(...dendro.map((h) => h.t))
    )
  })

  it('Alhaitham C4: his Dendro DMG runs 15 s from the new mirrors, not from the cast', () => {
    const sim = run('Alhaitham Q N4 N4 W11 E W1', ['Alhaitham'], {
      Alhaitham: 4,
    })
    const e = sim.hits.find(
      (h) => h.tag === 'skill' && h.path[1] === 'rushDmg'
    )!
    // 15 s from the cast (and its hitlag) have passed, but not 15 s from the mirrors 184 frames in
    expect(e.t).toBeGreaterThan(940)
    expect(state(e, 'Alhaitham.mirrorsConsumed')).toBe('0')
  })
})

/**
 * Alhaitham's Projection Attack ICD (1.6 s) is a status on his own clock (gcsim/kqmsim
 * `AddStatus(projectionICDKey, 96, true)`): his hitlag extends it. Measured against kqmsim on KQM
 * DB team dRwtpwtwLndP, whose Lunar-Charged count it decides.
 */
describe('Alhaitham Projection', () => {
  it('fires Projection Attacks on kqmsim’s frames (his hitlag extends the 1.6 s ICD)', () => {
    const members: CharacterKey[] = ['Alhaitham', 'Xingqiu', 'Aino', 'Ineffa']
    const half =
      'Xingqiu E D Q N1 -> Aino Q E -> Alhaitham Q -> Ineffa N1 E -> Alhaitham N3 D N3 E N3 CA D N3 D N3 D N3 D N3 D N3'
    const sim = simulateRotation({
      rotation: parseRotation(
        `Ineffa Q -> ${half} -> ${half}`,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { Xingqiu: 6, Aino: 6 },
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      repeats: 1,
      keep: 'all',
    })
    const projections = sim.hits
      .filter((h) => h.label.startsWith('Projection Attack') && h.t < 1400)
      .map((h) => h.t)
    // kqmsim's Projection Attack hits (its sample log's damage events, frames from the start), 2
    // later: Aino's Skill pauses her 2 frames in the game files, not in kqmsim
    const kqmsim = [
      614, 623, 633, 743, 752, 762, 871, 880, 890, 1000, 1009, 1019, 1114, 1123,
      1133, 1245, 1254, 1367, 1376,
    ].map((t) => t + 2)
    const start = sim.actions[0].start
    const ours = projections.map((t) => t - start)
    expect(ours).toHaveLength(kqmsim.length)
    ours.forEach((t, i) =>
      expect(Math.abs(t - kqmsim[i])).toBeLessThanOrEqual(5)
    )
  })
})

describe('Baizhu C1', () => {
  const casts = (cons: number, weapon?: WeaponKey) =>
    play('Baizhu E E E', ['Baizhu'], {
      cons,
      ...(weapon && { gear: { Baizhu: { weapon, refinement: 5 } } }),
    }).actions.map((a) => a.start)

  it('has two charges, which come back one after the other, 10 s each', () => {
    const [first, second] = casts(0)
    expect(second - first).toBe(23 + 600)
    const [a, b, c] = casts(1)
    expect(b - a).toBe(40)
    expect(c - a).toBe(23 + 600)
  })

  it('gets one back from Sacrificial Fragments', () => {
    const [a, , c] = casts(1, 'SacrificialFragments')
    expect(c - a).toBeLessThan(120)
  })
})

describe('Collei Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Collei's A1 Sprout needs a Dendro reaction while the ring is out (C2: always)", () => {
    const sprouts = (members: CharacterKey[], text: string, cons = 0) =>
      run(text, members, { Collei: cons }).hits.filter((h) =>
        h.label.startsWith('Floral Sidewinder')
      ).length
    expect(sprouts(['Collei'], 'Collei E W8')).toBe(0)
    expect(sprouts(['Collei'], 'Collei E W8', 2)).toBe(2)
    // Oz's Electro, then Floral Brush quickens it while the ring is out
    expect(
      sprouts(['Fischl', 'Collei'], 'Fischl E -> Collei E W8')
    ).toBeGreaterThan(0)
  })

  it("Collei's A4: her Dendro reactions in the Zone extend Trump-Card Kitty by up to 3 s", () => {
    const leaps = (members: CharacterKey[], text: string) =>
      run(text, members).hits.filter(
        (h) => h.label === 'Trump-Card Kitty (Leap)'
      ).length
    expect(leaps(['Collei'], 'Collei Q W10')).toBe(12)
    const extended = leaps(
      ['Fischl', 'Collei'],
      'Fischl E -> Collei Q N4 N4 N4 W10'
    )
    expect(extended).toBeGreaterThan(12)
    expect(extended).toBeLessThanOrEqual(18)
  })
})

describe("Emilie's case", () => {
  /** The case's level at each of its hits, and when */
  const cases = (text: string) =>
    play(text, ['Emilie'], { cons: 6 }).hits.flatMap(({ t, label }) => {
      const level = label.match(/^Lumidouce Case \(Level (\d)\)/)?.[1]
      return level ? [{ t, level }] : []
    })

  it('comes back from her Burst at the level it had, with 8 s for the next Scent', () => {
    const hits = cases('Emilie E N3 W1 Q W14')
    const levels = hits.map((h) => h.level).join('')
    expect(levels).toMatch(/^2+3+2+$/)
  })

  it('keeps Level 2 for 8 s from the last Scent her attacks give (C6)', () => {
    const last = cases('Emilie E N3 W11').findLast((h) => h.level === '2')!
    // (N3's Scent comes at 1.9 s; the Skill's own 8 s end at 8.3 s)
    expect(last.t / 60).toBeGreaterThan(9)
  })
})

describe('Kaveh bursts Dendro Cores', () => {
  function run(text: string, members: CharacterKey[]) {
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
  }

  it('his skill blooms the existing core at once instead of at its 5 s expiry', () => {
    // Nahida's Skill blooms Xingqiu's Hydro; Kaveh's E then bursts that core
    const blooms = (text: string) =>
      run(text, ['Xingqiu', 'Nahida', 'Kaveh'])
        .hits.filter((h) => h.label?.startsWith('Bloom'))
        .map((h) => h.t)
    const base = blooms('Xingqiu E -> Nahida E -> Kaveh W6')
    const sim = run('Xingqiu E -> Nahida E -> Kaveh E W6', [
      'Xingqiu',
      'Nahida',
      'Kaveh',
    ])
    const skill = sim.hits.find((h) => h.label === 'Artistic Ingenuity')!
    const [burst] = sim.hits.filter((h) => h.label?.startsWith('Bloom'))
    expect(burst.t - skill.t).toBeLessThan(10)
    expect(burst.t).toBeLessThan(base[0] - 200)
  })

  it('Nahida’s own Skill marks after its hit: the reaction it causes is not a Tri-Karma, the next one is', () => {
    const { hits } = run('Xingqiu E -> Nahida E -> Kaveh E W2', [
      'Xingqiu',
      'Nahida',
      'Kaveh',
    ])
    const t = (label: string) => hits.find((h) => h.label === label)!.t
    expect(t('Tri-Karma Purification')).toBe(t('Artistic Ingenuity') + 3)
  })
})

describe('Kinich', () => {
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(text, [
        { characterKey: 'Kinich', name: 'Kinich' },
      ]),
      members: ['Kinich'],
      elements: { Kinich: 'dendro' },
      constellations: { Kinich: cons },
      repeats: 1,
      keep: 'all',
    })

  it('gives the C6 bounce the Cannon’s own C2 first-shot bonus', () => {
    const sim = run('Kinich E N6 E W2', 6)
    const state = (label: string) =>
      sim.hits
        .find((h) => h.label === label)
        ?.states?.find((s) => s.path.join('.') === 'Kinich.c2FirstHit')?.value
    expect(state('Scalespiker Cannon')).toBe('on')
    expect(state('Scalespiker Cannon (C6)')).toBe('on')
  })

  it('builds Nightsoul points one at a time, 30 frames apart from the blessing’s start', () => {
    // 20 points: 1 every 30 frames from 39 frames in, +3 per Loop Shot, +4 for the blind spot.
    // Without shots the Cannon is ready on the 20th tick (39 + 19 x 30 = 609 frames in).
    const sim = run('Kinich E W9.5 E W2', 0)
    const cannon = sim.actions.filter((a) => a.text === 'E')[1]
    expect(cannon.start).toBeGreaterThanOrEqual(609)
    expect(sim.hits.some((h) => h.label.startsWith('Scalespiker Cannon'))).toBe(
      true
    )
  })
})

describe('Kirara Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Kirara's tap kick pauses her: a wait starts at 33 + 4 frames", () => {
    const sim = run('Kirara E W1', ['Kirara'])
    expect(sim.waits![0].start).toBe(37)
  })

  it('Kirara C1: without stats, 16,000 Max HP gives 2 extra Cat Grass Cardamoms', () => {
    const count = (cons: number) =>
      run('Kirara Q W16', ['Kirara'], { Kirara: cons }).hits.filter((h) =>
        h.label.startsWith('Cat Grass Cardamom')
      ).length
    expect(count(0)).toBe(6)
    expect(count(1)).toBe(8)
  })

  it('Kirara C4 waits 3.8 s on her clock between coordinated attacks', () => {
    const sim = run('Kirara E N4 N4 N4 N4 W1', ['Kirara'], { Kirara: 4 })
    const c4 = sim.hits.filter((h) => h.label === 'Steed of Skanda (C4)')
    expect(c4.length).toBeGreaterThanOrEqual(2)
    expect(c4[1].t - c4[0].t).toBeGreaterThan(229)
  })
})

describe('Lauma C6', () => {
  const run = (text: string, cons: number) => {
    const members: CharacterKey[] = ['Lauma']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Lauma: 'dendro' },
      constellations: { Lauma: cons },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })
  }

  it('converts normal attacks with Pale Hymn stacks into Lunar-Bloom DMG', () => {
    const c0 = run('Lauma Q N3 W1', 0)
    expect(c0.hits.filter((h) => h.path[0] === 'normal')).toHaveLength(3)
    const c6 = run('Lauma Q N3 W1', 6)
    const converted = c6.hits.filter(
      (h) => h.path.join('.') === 'constellation6.dmg2'
    )
    expect(converted).toHaveLength(3)
    expect(converted.every((h) => !h.applies)).toBe(true)
  })

  it('gains 2 Pale Hymn stacks per Frostgrove Lunar-Bloom hit', () => {
    // without the burst, the Frostgrove C6 hits alone give the stacks (at 78 and 195): a
    // converted normal spends one and its Lunar-Bloom hit another, so N2 (at ~185) has none left
    const sim = run('Lauma E W2 N3 W1', 6)
    expect(
      sim.hits.filter((h) => h.path.join('.') === 'constellation6.dmg1').length
    ).toBeGreaterThan(0)
    expect(
      sim.hits
        .filter((h) => h.characterKey === 'Lauma' && h.label.startsWith('N'))
        .map((h) => h.path.join('.'))
    ).toEqual(['constellation6.dmg2', 'normal.1', 'constellation6.dmg2'])
  })
})

describe('Nefer', () => {
  const members: CharacterKey[] = ['Nefer', 'Lauma', 'Xingqiu', 'Bennett']
  const run = (
    cons: number,
    text = 'Xingqiu E Q -> Lauma E -> Nefer E N1 CA CA CA Q -> Xingqiu'
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { Nefer: cons, Lauma: 0, Xingqiu: 6, Bennett: 0 },
      elements: {
        Nefer: 'dendro',
        Lauma: 'dendro',
        Xingqiu: 'hydro',
        Bennett: 'pyro',
      } as never,
    })
  const veilsAt = (sim: ReturnType<typeof run>, t: number) =>
    sim.buffWindows.find(
      (w) => w.path[1] === 'a1VeilStacks' && w.start <= t && t < w.end
    )?.value ?? ''

  it('performs Phantasm Performance with Verdant Dew, three times per Shadow Dance', () => {
    const sim = run(0)
    const shades = sim.hits.filter((h) =>
      h.label?.startsWith('Phantasm Performance (Shade')
    )
    expect(shades).toHaveLength(9)
    expect(sim.warnings).toEqual([])
  })
  it('turns Lunar-Blooms after her skill into Veils (3; C2: 5) that the burst consumes', () => {
    for (const [cons, first, max] of [
      [0, '3', '3'],
      [2, '5', '5'],
    ] as const) {
      const sim = run(cons)
      const pp = sim.hits.find(
        (h) => h.label === 'Phantasm Performance (Nefer 1)'
      )!
      const burst = sim.hits.find((h) => h.label === 'Sacred Vow (1)')!
      expect(veilsAt(sim, pp.t)).toBe(first)
      expect(
        burst.states?.find((x) => x.path[1] === 'burstVeilsAbsorbed')?.value
      ).toBe(max)
    }
  })
  it('C6: the second stage and the ending are Lunar-Bloom', () => {
    const sim = run(6)
    expect(
      sim.hits.some(
        (h) => h.label === 'Phantasm Performance (Nefer 2) (Lunar-Bloom)'
      )
    ).toBe(true)
    expect(
      sim.hits.filter((h) =>
        h.label?.startsWith('Phantasm Performance end (C6)')
      )
    ).toHaveLength(3)
  })

  const nefer = (sim: ReturnType<typeof run>) => ({
    at: (text: string) =>
      sim.actions
        .filter((a) => a.characterKey === 'Nefer' && a.text === text)
        .map((a) => a.start),
    hits: (label: string) =>
      sim.hits
        .filter((h) => h.characterKey === 'Nefer' && h.label.includes(label))
        .map((h) => h.t),
  })
  const team = 'Xingqiu E Q -> Lauma E -> Nefer'
  it('hits and is cancelled as counted in the frame count’s video', () => {
    const sim = nefer(run(0, `${team} E W5 CA CA N1 Q W1`))
    const [first, second] = sim.at('CA')
    // 84 frames from one performance to the next on no enemy, 9 more of hitlag on one
    expect(second - first).toBe(93)
    expect(sim.at('N1')[0] - second).toBe(98)
    expect(
      ['Nefer 1', 'Shade 1', 'Shade 2', 'Nefer 2', 'Shade 3'].map(
        (label) => sim.hits(`(${label})`)[0] - first
      )
    ).toEqual([30, 49, 57, 81, 81])
    const [burst] = sim.at('Q')
    expect(sim.hits('Sacred Vow').map((t) => t - burst)).toEqual([101, 145])
  })
  it('a cancelled performance loses her own second hit, not the shades', () => {
    for (const [cons, text, second, end] of [
      [0, 'CA D', 0, 0],
      [0, 'CA Q', 0, 0],
      [6, 'CA D', 0, 0],
      [6, 'CA Q', 1, 1],
      [6, 'CA', 1, 1],
    ] as const) {
      const sim = nefer(run(cons, `${team} E W8 ${text} -> Xingqiu`))
      expect(sim.hits('(Shade')).toHaveLength(3)
      expect(sim.hits('(Nefer 2)')).toHaveLength(second)
      expect(sim.hits('end (C6)')).toHaveLength(end)
    }
  })
  it('out of Verdant Dew she holds her Charged Attack until the next one', () => {
    const sim = nefer(run(0, `${team} E N1 3[CA D] E N1 3[CA D] W1`))
    expect(sim.hits('(Nefer 1)')).toHaveLength(6)
    expect(sim.hits('Charged Attack')).toEqual([])
    const starts = sim.at('CA')
    // (a Dew comes every 146 frames)
    expect(starts.slice(1).map((t, i) => t - starts[i])).toEqual([
      56, 56, 116, 146, 146,
    ])
  })
  it('without Lunar-Blooms it stays an ordinary one, at once', () => {
    const sim = nefer(
      simulateRotation({
        rotation: parseRotation('Nefer E CA CA W1', [
          { characterKey: 'Nefer', name: 'Nefer' },
        ]),
        members: ['Nefer'],
        constellations: { Nefer: 0 },
        elements: { Nefer: 'dendro' } as never,
      })
    )
    const [first, second] = sim.at('CA')
    expect(sim.hits('Charged Attack').map((t) => t - first)[0]).toBe(44)
    expect(second - first).toBe(53)
  })
})

describe('Tighnari Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Tighnari C4: a Tanglevine Shaft reaction raises the party's EM buff", () => {
    const sim = run('Fischl E -> Tighnari Q W9', ['Fischl', 'Tighnari'], {
      Tighnari: 4,
    })
    const values = sim.buffWindows
      .filter((w) => w.owner === 'Tighnari' && w.path[1] === 'c4')
      .map((w) => w.value)
    expect(values).toContain('after')
    expect(values).toContain('react')
  })

  it('Tighnari C2 starts after the mine hit', () => {
    const sim = run('Tighnari E W3', ['Tighnari'], { Tighnari: 2 })
    const mine = sim.hits.find((h) => h.label === 'Vijnana-Phala Mine')!
    const c2 = sim.buffWindows.find((w) => w.path[1] === 'c2EnemyField')!
    expect(c2.start).toBe(mine.t + 1)
  })
})

describe('Yaoyao Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Yaoyao's skill Yuegui throws burst radishes under Adeptal Legacy", () => {
    const sim = run('Yaoyao E Q W12', ['Yaoyao'])
    const q = sim.actions.find((a) => a.text === 'Q')!
    const skillYuegui = sim.hits.filter(
      (h) => h.label.startsWith('Radish (') && !h.label.includes('A1')
    )
    const inBurst = skillYuegui.filter(
      (h) => h.t >= q.start && h.t < q.start + 360
    )
    expect(inBurst.length).toBeGreaterThan(0)
    expect(inBurst.every((h) => h.path.join('.') === 'burst.radish')).toBe(true)
    const after = skillYuegui.filter(
      (h) => h.t >= q.start + 360 && h.label === 'Radish (Yuegui)'
    )
    expect(after.every((h) => h.path.join('.') === 'skill.dmg')).toBe(true)
  })

  it("Yaoyao's burst hit pauses her; her jump is the template's Loli jump", () => {
    expect(run('Yaoyao Q W1', ['Yaoyao']).waits![0].start).toBe(58)
    expect(run('Yaoyao J W1', ['Yaoyao']).waits![0].start).toBe(5)
  })
})

describe('Traveler (Dendro) (kqmsim internal/characters/traveler/common/dendro)', () => {
  const frames = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)

  it('E hits at 28 f (skill.go); the Lea Lotus Lamp from 91 f, every 1.5 s for 12 s (burst.go)', () => {
    expect(
      frames(play('TravelerDendro E W2', ['TravelerDendro']), 'skill.dmg')
    ).toEqual([28])
    expect(
      frames(play('TravelerDendro Q W13', ['TravelerDendro']), 'burst.lampDmg')
    ).toEqual([91, 181, 271, 361, 451, 541, 631, 721])
  })
})
