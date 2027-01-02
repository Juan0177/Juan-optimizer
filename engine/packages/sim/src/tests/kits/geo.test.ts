/**
 * Geo characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { energyCalcData } from '../../energyCalcData'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'
import { type Cons, hitFrames, play } from '../kit'

describe('Arataki Itto kit', () => {
  function playOnce(text: string) {
    const members: CharacterKey[] = ['AratakiItto']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: { AratakiItto: 0 },
      repeats: 1,
      keep: 'all',
    })
  }

  const slashes = (sim: ReturnType<typeof simulateRotation>) =>
    sim.hits
      .filter((h) => h.path[0] === 'charged')
      .map((h) => h.label.replace('Arataki Kesagiri ', ''))

  it('gains a Superlative Superstrength stack from N1 -> Q (gcsim burst[prestack=1])', () => {
    // prestack 1 + N1 in the burst 1 + Ushi 1: two combo slashes before the final one
    expect(slashes(playOnce('Itto N1 Q N1 E 3[CA] W1'))).toEqual([
      'Combo Slash',
      'Combo Slash',
      'Final Slash',
    ])
    // no N1 before the burst: one stack fewer
    expect(slashes(playOnce('Itto Q N1 E 3[CA] W1'))).toEqual([
      'Combo Slash',
      'Final Slash',
      'Saichimonji Slash',
    ])
  })
  it('cancels a sped-up Final Slash no earlier than its hit (gcsim CanQueueAfter)', () => {
    const sim = playOnce('Itto N1 Q N1 E 3[CA] D W1')
    const final = sim.actions.findIndex(
      (a) => a.variant?.key === 'kesagiriFinal'
    )
    // after two combo slashes (A1 +20% ATK SPD): its hit 71 - 25 windup, then 10 frames of hitlag
    expect(sim.actions[final + 1].start - sim.actions[final].start).toBe(56)
  })
})

describe('Kachina', () => {
  const members: CharacterKey[] = ['Kachina', 'Bennett']
  const run = (text: string, cons = 0) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { Kachina: cons, Bennett: 0 },
      elements: { Kachina: 'geo', Bennett: 'pyro' },
      repeats: 1,
      keep: 'all',
    })
  const slams = (sim: ReturnType<typeof run>, label: string) =>
    sim.hits.filter((h) => h.characterKey === 'Kachina' && h.label === label)

  it('slams with the independent Twirly every 2 s until 60 Nightsoul points drain (24 s)', () => {
    const sim = run('Kachina E W30')
    const t = slams(sim, 'Turbo Twirly').map((h) => h.t)
    // drain 2.5 / s from 60 points: the Blessing (and Twirly) end at 24 s
    expect(t.length).toBeGreaterThanOrEqual(11)
    expect(t.length).toBeLessThanOrEqual(12)
    expect(t[1] - t[0]).toBe(120)
    expect(Math.max(...t)).toBeLessThan(24 * 60 + 40)
  })
  it('spends 10 points per mounted slam (the Blessing ends sooner)', () => {
    const idle = slams(run('Kachina hE W30'), 'Turbo Twirly (mounted)')
    expect(idle).toHaveLength(0)
    const sim = run('Kachina hE N3 W30')
    expect(slams(sim, 'Turbo Twirly (mounted)')).toHaveLength(3)
  })
  it('C2: the burst brings back a Twirly with 20 points', () => {
    const c0 = slams(run('Kachina Q W30'), 'Turbo Twirly')
    const c2 = slams(run('Kachina Q W30', 2), 'Turbo Twirly')
    expect(c0).toHaveLength(0)
    // 20 points last 8 s: three or four slams
    expect(c2.length).toBeGreaterThanOrEqual(3)
    expect(c2.length).toBeLessThanOrEqual(4)
  })
})

describe('Linnea (frames and constellations)', () => {
  const members: CharacterKey[] = ['Linnea', 'Zibai']
  /** Ten direct Lunar-Crystallize hits, 30 frames apart */
  const lunar: KitModel = {
    characterKey: 'Zibai',
    element: 'geo',
    source: 'test',
    act(ctx) {
      for (let i = 0; i < 10; i++)
        ctx.hit(30 * i, {
          path: ['skill', 'stride2Dmg'],
          tag: 'directLunarCrystallize',
          element: 'geo',
          label: 'Probe',
        })
      return { frames: 1 }
    },
  }
  const run = (text: string, constellation: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Linnea: 'geo', Zibai: 'geo' },
      constellations: { Linnea: constellation },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
      kits: { Linnea: kitModels.Linnea, Zibai: lunar },
    })
  const catalog = (sim: ReturnType<typeof run>) =>
    sim.hits
      .filter((h) => h.label === 'Probe')
      .map(
        (h) => h.states?.find((s) => s.path[1] === 'c1TeamStacks')?.value ?? ''
      )

  it('releases the aimed shot at the normal attack’s release and dashes in 20 frames', () => {
    const sim = run('Linnea N1 C D W1', 0)
    expect(sim.actions.map((a) => a.start)).toEqual([0, 15, 101])
  })

  it('C1: a Skill gives 6 Field Catalog stacks, one per Lunar-Crystallize hit (C6: 18, two per hit)', () => {
    expect(catalog(run('Linnea E -> Zibai E W6', 1))).toEqual([
      ...Array(6).fill('on'),
      ...Array(4).fill(''),
    ])
    expect(catalog(run('Linnea E -> Zibai E W6', 6))).toEqual(
      Array(9).fill('on').concat([''])
    )
  })
})

describe('Navia kit', () => {
  /** Plays a rotation once (every member at `cons`) and keeps everything */
  const playOnce = (text: string, members: CharacterKey[], cons: number) =>
    play(text, members, { cons })

  /** Frames of the hits with a given label */

  it("recovers Crystalshot's two charges one after the other (gcsim's charge queue)", () => {
    const sim = playOnce('Navia E E E W1', ['Navia'], 0)
    expect(sim.actions.map((a) => a.start)).toEqual([0, 40, 551])
  })
  it("fires a held Crystalshot at gcsim's shortest hold (41 frames)", () => {
    const sim = playOnce('Navia hE W2', ['Navia'], 0)
    expect(hitFrames(sim, 'Rosula Shardshot (5 shots)')).toEqual([50])
    expect(hitFrames(sim, 'Surging Blade')).toEqual([105])
  })
  it("takes the held Crystalshot's frames from the Shrapnel it fires, with Shrapnel from any Crystallize shield", () => {
    const members: CharacterKey[] = ['Bennett', 'Navia']
    // (a party member's three shard pickups land during Navia's hold, before it fires)
    const shields = (at: number[]): KitModel => ({
      characterKey: 'Bennett',
      element: 'pyro',
      source: 'test',
      act(c) {
        for (const d of at)
          c.hit(d, {
            path: ['_marker', 'shield', '906', '', 'crystallize'],
            tag: 'other',
            element: 'physical',
            label: 'Crystallize shield',
          })
        return { frames: 30 }
      },
    })
    const play = (at: number[]) =>
      simulateRotation({
        rotation: parseRotation(
          'Bennett E -> Navia hE N1 W1',
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        elements: { Bennett: 'pyro', Navia: 'geo' },
        constellations: {},
        repeats: 1,
        keep: 'all',
        kits: { Bennett: shields(at), Navia: kitModels.Navia },
        reactions: { onHit() {} },
      })
    const intoN1 = (sim: ReturnType<typeof play>) =>
      sim.actions[2].start - sim.actions[1].start
    expect(intoN1(play([]))).toBe(70)
    const fired = play([50, 55, 60])
    expect(hitFrames(fired, 'Rosula Shardshot (11 shots)')).toHaveLength(1)
    expect(intoN1(fired)).toBe(73)
  })
})

describe('Geo Traveler', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('C2: a fourth meteorite destroys the oldest of three, which explodes', () => {
    const sim = run('TravelerGeo E W6 E W6 E W6 E W1', ['TravelerGeo'], {
      TravelerGeo: 2,
    })
    const casts = sim.hits.filter((h) => h.path.join('.') === 'skill.dmg')
    const blasts = sim.hits.filter(
      (h) => h.path.join('.') === 'constellation2.dmg'
    )
    expect(casts).toHaveLength(4)
    expect(blasts).toHaveLength(1)
    expect(blasts[0].t).toBe(casts[3].t)
  })
  it('the burst snapshots at the cast; C1 lasts until 2 s after the last 1 s tick', () => {
    const sim = run('TravelerGeo Q W16', ['TravelerGeo'], { TravelerGeo: 1 })
    const q = sim.hits.filter((h) => h.path.join('.') === 'burst.dmg')
    expect(q.every((h) => h.snapshotT === sim.actions[0].start)).toBe(true)
    const c1 = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'TravelerGeo.geoC1BurstArea'
    )
    expect(c1.at(-1)!.end - c1[0].start).toBe(900)
  })
})

describe('Xilonen', () => {
  const members: CharacterKey[] = ['Xilonen', 'Fischl', 'Bennett']
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Xilonen: 'geo', Fischl: 'electro', Bennett: 'pyro' },
      constellations: { Xilonen: cons },
      repeats: 1,
      keep: 'all',
    })

  it('C2: her Samplers’ 90-point burst cuts an Electro member’s burst cooldown by 6 s', () => {
    const at = (cons: number) => {
      const sim = run('Fischl Q -> Xilonen E N2 -> Fischl Q W1', cons)
      const qs = sim.actions.filter(
        (a) => a.characterKey === 'Fischl' && a.text === 'Q'
      )
      return qs[1].start - qs[0].start
    }
    expect(at(0) - at(2)).toBe(6 * 60)
  })

  it('C6 heals the party every 1.5 s of its window and the window ends with Nightsoul', () => {
    const sim = run('Xilonen E N1 W6', 6)
    const heals = sim.hits.filter(
      (h) => h.label === 'Imperishable Night Carnival (Heal)'
    )
    expect(heals).toHaveLength(3)
    const window = sim.buffWindows.find(
      (w) => w.path.join('.') === 'Xilonen.c6Imperishable' && w.value === 'on'
    )!
    // (5 s on her clock: N1's hitlag comes on top)
    const [n1] = sim.hits.filter((h) => h.label === 'Blade Roller hitlag')
    expect(window.end - window.start).toBeLessThanOrEqual(
      5 * 60 + (n1?.animationPause ?? 6)
    )
  })
})

describe('Zhongli kit', () => {
  /** Plays a rotation once (every member at `cons`) and keeps everything */
  const playOnce = (text: string, members: CharacterKey[], cons: number) =>
    play(text, members, { cons })

  /** Frames of the hits with a given label */

  it('replaces the newest stele at the maximum, and steles do not resonate with each other', () => {
    const sim = playOnce('Zhongli E W1 E W1 E W4', ['Zhongli'], 1)
    expect(hitFrames(sim, 'Stone Stele')).toEqual([24, 286, 548])
    // one tick per standing stele: the first (24) keeps ticking, the second (286) was replaced
    expect(hitFrames(sim, 'Stone Stele (tick)')).toEqual([
      144, 264, 384, 406, 504, 526, 624, 668, 744,
    ])
    expect(hitFrames(sim, 'Stone Stele (resonance)')).toEqual([])
  })

  describe('Enlightened (7.4 beta text and game files), with Yelan for Accord', () => {
    const accord: CharacterKey[] = ['Zhongli', 'Yelan']

    it('a stele’s resonance plays Empyrean Resonance 0.1 s later (0U, no ICD), at most once every 1.8 s, and its 6 s RES shred', () => {
      const sim = playOnce('Zhongli E W1 E W3', accord, 1)
      expect(hitFrames(sim, 'Empyrean Resonance')).toEqual([150, 270, 390])
      // (alone he has no Accord)
      expect(
        hitFrames(
          playOnce('Zhongli E W5', ['Zhongli'], 1),
          'Empyrean Resonance'
        )
      ).toEqual([])
      const hit = sim.hits.find((h) => h.label === 'Empyrean Resonance')!
      expect([hit.applies ?? false, hit.icd]).toEqual([false, 'none'])
      const shred = sim.buffWindows.filter(
        (w) => w.path.join('.') === 'Zhongli.empyreanHit'
      )
      expect([shred[0].start, shred[0].end]).toEqual([150, 150 + 360])
    })

    it('Empyrean Resonance’s cooldown is each active character’s own', () => {
      const sim = playOnce(
        'Zhongli E W1 E W90f -> Bennett N1 W3',
        [...accord, 'Bennett'],
        1
      )
      // ticks at 144, 264, 384 (Zhongli active), 406 (Bennett), 504 (Bennett, on cooldown), 526
      const n1 = sim.actions.at(-1)!.start
      expect(n1).toBeGreaterThan(384)
      expect(n1).toBeLessThan(406)
      expect(hitFrames(sim, 'Empyrean Resonance').slice(0, 5)).toEqual([
        150, 270, 390, 412, 532,
      ])
    })

    it('Planet Befall leaves a stele as it lands (C2: two), within the most he can have', () => {
      const steles = (text: string, members: CharacterKey[], cons: number) =>
        hitFrames(play(text, members, { cons }), 'Stone Stele')
      expect(steles('Zhongli Q W1', accord, 0)).toEqual([101])
      expect(steles('Zhongli Q W1', accord, 2)).toEqual([101, 101])
      expect(steles('Zhongli Q W1', ['Zhongli', 'Bennett'], 2)).toEqual([])
      const ticks = (cons: number) =>
        hitFrames(
          play('Zhongli E Q W2', accord, { cons }),
          'Stone Stele (tick)'
        )
      // the Skill's stele (24) goes as the Burst's (38 + 101) comes; C1: both stand; C2: two new
      // ones alone
      expect(ticks(0)).toEqual([259])
      expect(ticks(1)).toEqual([144, 259, 264])
      expect(ticks(2)).toEqual([259, 259])
    })

    it('C2: a Skill after the Burst replaces one of its two steles', () => {
      const ticks = hitFrames(
        play('Zhongli Q E W3', accord, { cons: 2 }),
        'Stone Stele (tick)'
      )
      // (both of the Burst's at 221; the Skill's stands from 139 + 24)
      expect(ticks.slice(0, 3)).toEqual([221, 283, 341])
    })

    it('a stele’s hit drops 1 particle with Accord, half of one without, at most once every 1.5 s', () => {
      const drops = (members: CharacterKey[]) =>
        play('Zhongli E W3', members)
          .hits.filter((h) => h.path[1] === 'turretParticles')
          .map((h) => [h.t, h.path[2]])
      expect(drops(accord)).toEqual([
        [24, '1'],
        [144, '1'],
      ])
      expect(drops(['Zhongli', 'Bennett'])).toEqual([
        [24, '0.5'],
        [144, '0.5'],
      ])
    })

    it('C2: Planet Befall has the Lithic Unity of its own state, without a stele', () => {
      const unity = (members: CharacterKey[], cons: number) =>
        play('Zhongli Q W1', members, { cons })
          .buffWindows.filter(
            (w) => w.path.join('.') === 'Zhongli.lithicUnity' && w.start <= 101
          )
          .map((w) => [w.start, w.end >= 102])
      expect(unity(accord, 1)).toEqual([])
      expect(unity(accord, 2)).toEqual([[73, true]])
      expect(unity(['Zhongli', 'Bennett'], 2)).toEqual([])
    })

    it('C1: 139% with two steles standing', () => {
      const c1 = (cons: number) =>
        play('Zhongli E Q W4', accord, { cons })
          .hits.filter((h) => h.label === 'Empyrean Resonance')
          .map(
            (h) =>
              h.states?.find((s) => s.path[1] === 'c1TwoSteles')?.value ?? ''
          )
      // (C0: one stele; C1: the Burst's stands from 139, before the first resonance at 144)
      expect(c1(0)).toEqual(['', ''])
      expect(c1(1)).toEqual(['on', 'on', 'on'])
    })

    it('Lithic Unity lasts as long as a stele stands, from after its first hit', () => {
      const unity = (members: CharacterKey[]) =>
        play('Zhongli E W1', members)
          .buffWindows.filter((w) => w.path.join('.') === 'Zhongli.lithicUnity')
          .map((w) => [w.start, w.end])
      expect(unity(accord)).toEqual([[25, 25 + 1860]])
      expect(unity(['Zhongli', 'Bennett'])).toEqual([])
    })

    it('a held Skill always leaves a stele, the newest replaced at the most he can have', () => {
      const sim = play('Zhongli E W5 hE W3', ['Zhongli'])
      const hold = sim.actions.find((a) => a.text === 'hE')!.start
      expect(hitFrames(sim, 'Stone Stele')).toEqual([24, hold + 48])
      expect(
        hitFrames(sim, 'Stone Stele (tick)').filter((t) => t > hold + 48)
      ).toEqual([hold + 168])
    })

    it('C6: a resonance gives Splendorous Heavens (once every 3.8 s), spent by the active character’s next hit', () => {
      const sim = play(
        'Zhongli E -> Bennett W3 N1 W5 N1 W1',
        [...accord, 'Bennett'],
        {
          cons: { Zhongli: 6 },
        }
      )
      const n1 = sim.hits
        .filter((h) => h.characterKey === 'Bennett' && h.path[0] === 'normal')
        .map((h) => h.t)
      const spear = sim.hits.filter(
        (h) => h.label === 'Splendorous Heavens (C6)'
      )
      expect(spear.map((h) => h.t)).toEqual(n1.map((t) => t + 27))
      expect(spear[0].characterKey).toBe('Zhongli')
      expect(spear[0].applies ?? false).toBe(false)
    })

    it('C6: Splendorous Heavens stays with a character who leaves the field, and Zhongli’s own steles spend his', () => {
      const members: CharacterKey[] = [...accord, 'Fischl', 'Bennett']
      const spears = (text: string) => {
        const sim = play(text, members, { cons: { Zhongli: 6 } })
        return { sim, at: hitFrames(sim, 'Splendorous Heavens (C6)') }
      }
      // Fischl, active at the first tick (144), leaves; her Oz’s hit off the field spends it
      const off = spears('Zhongli E -> Fischl W2 E -> Bennett W2')
      const oz = off.sim.hits.find(
        (h) => h.characterKey === 'Fischl' && h.t > 144 && h.tag === 'skill'
      )!
      expect(off.at[0]).toBe(oz.t + 27)
      // Zhongli, active at the tick: the Empyrean Resonance after it is his next hit
      expect(spears('Zhongli E W3').at[0]).toBe(144 + 6 + 27)
    })

    it('C6: no Splendorous Heavens, and no cooldown, while the active character still holds it', () => {
      const sim = play(
        'Zhongli E -> Bennett W10 N1 W3 N1 W1',
        [...accord, 'Bennett'],
        { cons: { Zhongli: 6 } }
      )
      const n1 = sim.hits
        .filter((h) => h.characterKey === 'Bennett' && h.path[0] === 'normal')
        .map((h) => h.t)
      // (gained at 144 and held to the first hit; the tick after that hit gives the next one)
      expect(hitFrames(sim, 'Splendorous Heavens (C6)')).toEqual(
        n1.map((t) => t + 27)
      )
      expect(n1[1] - n1[0]).toBeLessThan(228)
    })

    it('C4: Max HP +50% for 15 s after the Burst', () => {
      const sim = play('Zhongli Q W1', ['Zhongli'], { cons: 4 })
      expect(
        sim.buffWindows
          .filter((w) => w.path.join('.') === 'Zhongli.c4AfterBurst')
          .map((w) => [w.start, w.end])
      ).toEqual([[0, 900]])
    })
  })
})

describe('Zibai Kit', () => {
  const members: CharacterKey[] = ['Zibai', 'Columbina']
  const run = (text: string, constellation: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Zibai: 'geo', Columbina: 'hydro' },
      constellations: { Zibai: constellation },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })
  const shifts = (sim: ReturnType<typeof run>) =>
    sim.hits
      .filter((h) => h.characterKey === 'Zibai' && h.tag === 'normal')
      .map((h) => h.path[1])

  describe('Zibai (constellations)', () => {
    it('C4 keeps the normal sequence across a Stride, and Scattermoon Splendor powers the next N4', () => {
      expect(shifts(run('Zibai E N1 E N3 W1', 1))).toEqual([
        'shift1Dmg',
        'shift1Dmg',
        'shift2Dmg',
        'shift3Dmg',
        'shift3Dmg',
      ])
      const c4 = run('Zibai E N1 E N3 W1', 4)
      expect(shifts(c4)).toEqual([
        'shift1Dmg',
        'shift2Dmg',
        'shift3Dmg',
        'shift3Dmg',
        'shift4Dmg',
      ])
      const gleam = c4.hits.find((h) => h.path[1] === 'shift4GleamDmg')!
      expect(gleam.states).toContainEqual({
        owner: 'Zibai',
        path: ['Zibai', 'c4Splendor'],
        value: 'on',
      })
    })

    it('C6 elevates by the Radiance spent above 70, and C2 follows the mode', () => {
      const sim = run('Zibai E E W3', 6)
      expect(sim.buffWindows.find((w) => w.path[1] === 'c6Point')?.value).toBe(
        '30'
      )
      const mode = sim.buffWindows.filter((w) => w.path[1] === 'c2ShiftMode')
      expect(mode.some((w) => w.value === 'on')).toBe(true)
    })
  })

  describe('Zibai (Lunar Phase Shift particles, game files)', () => {
    const drops = (sim: ReturnType<typeof run>) =>
      sim.hits
        .filter(
          (h) =>
            h.characterKey === 'Zibai' &&
            h.path[0] === '_marker' &&
            h.path[1] === 'turretParticles'
        )
        .map((h) => h.t)
    it('drops 1 particle on a hit in the mode, at most once per 2 s; none before it, from her Charged Attack or Burst', () => {
      expect(drops(run('Zibai N4 CA Q W2', 0))).toEqual([])
      const sim = run('Zibai E N4 N4 N4 N4 W1', 0)
      const times = drops(sim)
      expect(times.length).toBeGreaterThanOrEqual(3)
      const first = sim.hits.find(
        (h) => h.characterKey === 'Zibai' && h.path[1] === 'shift1Dmg'
      )!
      expect(times[0]).toBe(first.t)
      for (let i = 1; i < times.length; i++)
        expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(121)
      expect(drops(run('Zibai E CA CA Q W2', 0))).toEqual([])
    })

    it('drops 6 over the KQM combo played in its team, what a typed Skill counts in the ER calculator', () => {
      const rotation = play(
        'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E N4 E -> Linnea',
        ['Zibai', 'Illuga', 'Linnea', 'Columbina'],
        { cons: { Illuga: 6 } }
      )
      expect(drops(rotation)).toHaveLength(6)
      expect(energyCalcData.Zibai?.skills[0]?.particles).toBe(6)
    })
  })

  it('Lunar-Crystallize gives her Radiance only with Ascendant Gleam (tooltip), so without it a Stride waits', () => {
    /** Between the Strides, by the third member, who never takes the field (s) */
    const apart = (third: CharacterKey) => {
      const strides = play('Yelan E Q -> Zibai E N4 E N4 E W1', [
        'Zibai',
        'Yelan',
        third,
      ])
        .actions.filter((a) => a.characterKey === 'Zibai' && a.text === 'E')
        .map((a) => a.start)
      return (strides[2] - strides[1]) / 60
    }
    expect(apart('Linnea')).toBeCloseTo(2.9, 1)
    // (10 a second, and 15 from N4's hits: 70)
    expect(apart('Zhongli')).toBeGreaterThan(5)
  })

  it("plays the mode's zero-damage hit, but makes no attack of it (a nameless 0 DMG row)", () => {
    const sim = play('Zibai E N4', ['Zibai'])
    expect(sim.hits.some((h) => h.path.join('.') === 'skill.castDmg')).toBe(
      true
    )
    const attacks = rotationAttacks(sim).Zibai ?? []
    expect(attacks.length).toBeGreaterThan(0)
    expect(attacks.some((a) => a.path.join('.') === 'skill.castDmg')).toBe(
      false
    )
  })
})

describe("Zhongli's Jade Shield shred", () => {
  /** Each of Zhongli's attacks (path) with the shred's state on it */
  const shredded = (text: string, cons: number, partner: CharacterKey) =>
    rotationAttacks(play(text, ['Zhongli', partner], { cons })).Zhongli!.map(
      (a) => [
        a.path.join('.'),
        a.states?.find((s) => s.path.join('.') === 'Zhongli.skill')?.value ??
          '',
      ]
    )

  it('a held E’s hit and its new stele’s first hit are not shredded, the stele’s ticks are (kqmsim queues the shield after them)', () => {
    expect(shredded('Zhongli hE W5', 0, 'Yelan')).toEqual([
      ['skill.holdDMG', ''],
      ['skill.stele', ''],
      // (the first tick, before the first Empyrean Resonance's RES shred, and the later ones)
      ['skill.resonance', 'on'],
      ['lockedPassive.empyreanDmg', 'on'],
      ['skill.resonance', 'on'],
    ])
  })

  it('the enemy’s hitlag prolongs only the last of its shreds, one every 0.3 s (gcsim)', () => {
    const text = 'Zhongli hE -> Itto E Q 6[N4 CA] W5'
    const sim = play(text, ['Zhongli', 'AratakiItto'])
    const shield = hitFrames(sim, 'Jade Shield')[0]
    const [first, last] = sim.buffWindows
      .filter((w) => w.path.join('.') === 'Zhongli.skill')
      .map(({ start, end, hitlag }) => ({ start, end, hitlag }))
    expect(first).toEqual({ start: shield + 1, end: shield + 1188 })
    expect(last).toEqual({
      start: shield + 1188,
      end: shield + 1248,
      hitlag: 'enemy',
    })
  })

  it('C2: shredded from the cast (Debuff_On_GeoOrder) to 20.8 s after Planet Befall, which brings the shield (game files)', () => {
    const sim = play('Zhongli Q N1', ['Zhongli', 'Bennett'], { cons: 2 })
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Zhongli.skill')
        .map((w) => [w.start, w.end])
    ).toEqual([
      [0, 101 + 1188],
      [101 + 1188, 101 + 1248],
    ])
    expect(hitFrames(sim, 'Planet Befall')).toEqual([101])
    expect(hitFrames(sim, 'Jade Shield (C2)')).toEqual([101])
    expect(shredded('Zhongli Q N1', 2, 'Bennett')).toEqual([
      ['burst.dmg', 'on'],
      ['normal.0', 'on'],
    ])
  })
})
