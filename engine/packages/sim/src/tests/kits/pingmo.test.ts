/**
 * Pingmo (7.4 beta) played by the simulator: no reference sim has her yet, so these check the kit
 * against the beta text, the game files and the assumptions written in `kits/Pingmo.ts` (her
 * Skill's and Burst's frames as measured, Shenhe's for the rest).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { energyCalcData } from '../../energyCalcData'
import { kitModels } from '../../kits'
import { icdTracker } from '../../reactionIcd'
import type { HitTag, KitModel, SimHit } from '../../types'
import { type Cons, hitFrames, hitsOf, play } from '../kit'

const p = allStats.char.skillParam.Pingmo
const sec = (s: number) => Math.round(s * 60)
/** The frames her Skill and her Burst hit at */
const SKILL = 36
const BURST = 104
const state = (hit: SimHit, path: string) =>
  hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''
const cleansed = (hits: SimHit[], member: CharacterKey) =>
  hits.filter(
    (h) => h.characterKey === member && state(h, 'Pingmo.cleansing') === 'on'
  ).length
const windows = (sim: ReturnType<typeof play>, path: string) =>
  sim.buffWindows
    .filter((w) => w.path.join('.') === `Pingmo.${path}`)
    .map((w) => [w.value, w.start, w.end])

/** A member whose Skill only lands hits of this tag, at these frames after it */
const probe = (
  characterKey: CharacterKey,
  tag: HitTag,
  frames: number[]
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  act(ctx) {
    for (const t of frames)
      ctx.hit(t, {
        path: [tag, 'dmg'],
        tag,
        element: 'pyro',
        label: 'Probe',
      })
    return { frames: 1 }
  },
})

describe('Pingmo', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const enigmaEvery = sec(p.skill[5][0])

  /** Bennett landing these hits on the field, his Skill starting `at` */
  const active = (text: string, frames: (at: number) => number[]) => {
    const at = play(text, ['Pingmo', 'Bennett'], {
      kits: { ...kitModels, Bennett: probe('Bennett', 'normal', []) },
    }).actions.at(-1)!.start
    const kits = {
      ...kitModels,
      Bennett: probe(
        'Bennett',
        'normal',
        frames(at).map((t) => t - at)
      ),
    }
    return play(`${text} W40`, ['Pingmo', 'Bennett'], { kits })
  }
  const from = (start: number, n: number, step = 1) =>
    Array.from({ length: n }, (_, i) => start + i * step)

  it("the Skill's realm makes its first Enigma 18 frames in, then one every 3.2 s for 20 s: an active hit manifests each as a Lake Lotus (Hydro, no DMG)", () => {
    // (a hit on every frame takes each Enigma as it appears)
    const sim = active('Pingmo E -> Bennett E', (at) => from(at, 1500))
    expect(hitFrames(sim, 'Sanctifying Strains')).toEqual([SKILL])
    const lotuses = sim.hits.filter((h) => h.label === 'Lake Lotus (Hydro)')
    // (the hit a frame after the Enigma, or once the 3 s cooldown is over)
    let ready = sim.hits.find((h) => h.label === 'Probe')!.t
    const taken = from(SKILL + 18, 7, enigmaEvery).map((made, i) => {
      // (the second one is timed before these hits are: the hit on its own frame takes it)
      const t = Math.max(ready, i === 1 ? made : made + 1)
      ready = t + sec(3)
      return t
    })
    expect(lotuses.map((h) => h.t)).toEqual(taken.map((t) => t + 1))
    expect([lotuses[0].element, lotuses[0].damage]).toEqual(['hydro', false])
    // (none left for the Skill's own hit)
    expect(hitFrames(sim, 'Mountain Pavilion (Hydro)')).toEqual([])
  })

  it('Enigmas wait up to 10 s to manifest, past the end of the realm too', () => {
    // the realm ends at 1236; the Enigmas of 822, 1014 and 1206 still wait
    const waiting = [5, 6, 7].map((k) => SKILL + 18 + (k - 1) * enigmaEvery)
    const lotus = (frames: number[]) =>
      hitFrames(
        active('Pingmo E -> Bennett E', () => frames),
        'Lake Lotus (Hydro)'
      )
    const late = [waiting[0] + 599, waiting[1] + 599, waiting[2] + 599]
    expect(late[0]).toBeGreaterThan(SKILL + 1200)
    expect(lotus(late)).toEqual(late.map((t) => t + 1))
    expect(lotus([waiting[2] + 600])).toEqual([])
  })

  it('a recast extends the realm and its Enigma timer goes on', () => {
    const sim = play(
      'Pingmo E -> Bennett E W18 -> Pingmo E -> Bennett E W40',
      ['Pingmo', 'Bennett'],
      {
        kits: {
          ...kitModels,
          Bennett: probe('Bennett', 'normal', from(0, 1500)),
        },
      }
    )
    const recast = hitFrames(sim, 'Sanctifying Strains')[1]
    expect(recast).toBeLessThan(SKILL + 1200)
    // (from the cast's timer: 2 frames later, taken by the next frame's hit)
    const made = from(SKILL + 18, 40, enigmaEvery).filter(
      (t) => t < recast + 1200
    )
    expect(made).toHaveLength(13)
    expect(hitFrames(sim, 'Lake Lotus (Hydro)').slice(-4)).toEqual(
      made.slice(-4).map((t) => t + 2)
    )
  })

  it('a Lake Lotus manifests as the active character starts a Normal Attack, so its hit has the Cleansing', () => {
    // (C2: Bennett gains it too)
    const sim = run(
      'Pingmo E W1 -> Bennett N1',
      ['Pingmo', 'Bennett', 'Xiao'],
      { Pingmo: 2 }
    )
    const start = sim.actions.find((a) => a.text === 'N1')!.start
    const n1 = sim.hits.find((h) => h.characterKey === 'Bennett')!
    expect(hitFrames(sim, 'Lake Lotus (Hydro)')).toEqual([start + 1])
    expect(n1.t).toBeGreaterThan(start + 1)
    expect(state(n1, 'Pingmo.cleansing')).toBe('on')
  })

  it('Burst: an Epiphany realm whose Enigmas deal Burst DMG, an Arbored Zithersong every 3.4 s for 20 s, landing 45 frames later', () => {
    const sim = run('Pingmo Q W20', ['Pingmo'])
    expect(hitFrames(sim, 'Threefold Heart-Strings')).toEqual([BURST])
    const zithers = from(BURST, 6, sec(p.burst[6][0]))
      .slice(1)
      .map((t) => t + 45)
    expect(hitFrames(sim, 'Arbored Zithersong')).toEqual(zithers)
    expect(
      sim.hits.find((h) => h.label === 'Arbored Zithersong')?.path
    ).toEqual(['burst', 'zitherDmg'])
    // a Zithersong is a Burst hit: with an Enigma waiting, it manifests a Mountain Pavilion (4 s CD)
    expect(hitFrames(sim, 'Mountain Pavilion')).toEqual(
      [zithers[0], zithers[2], zithers[4]].map((t) => t + 1)
    )
  })

  it('the Epiphany outlasts its realm by 3 s: Enigmas deal their DMG in them, and a Skill keeps the Zithersongs coming', () => {
    const labels = (sim: ReturnType<typeof play>, from: number, to: number) =>
      sim.hits
        .filter((h) => h.characterKey === 'Pingmo' && h.t > from && h.t <= to)
        .map((h) => h.label)
    // (an active hit 21.5 s and one 23.5 s after the Burst's)
    const at = (seconds: number) => BURST + sec(seconds)
    const late = play('Pingmo Q -> Bennett E W40', ['Pingmo', 'Bennett'], {
      kits: {
        ...kitModels,
        Bennett: probe('Bennett', 'normal', [0]),
      },
    })
    const cast = late.actions.find((a) => a.characterKey === 'Bennett')!.start
    const manifested = (seconds: number) => {
      const sim = play('Pingmo Q -> Bennett E W40', ['Pingmo', 'Bennett'], {
        kits: {
          ...kitModels,
          Bennett: probe('Bennett', 'normal', [at(seconds) - cast]),
        },
      })
      return labels(sim, at(seconds), at(seconds) + 1)
    }
    expect(manifested(21.5)).toEqual(['Lake Lotus'])
    expect(manifested(23.5)).toEqual(['Lake Lotus (Hydro)'])
    const zithers = (text: string) =>
      hitFrames(run(text, ['Pingmo']), 'Arbored Zithersong').length
    expect(zithers('Pingmo Q W30')).toBe(5)
    // (the sixth, 20.4 s in)
    expect(zithers('Pingmo Q W10 E W20')).toBe(6)
  })

  it("the Burst's hit has its own buffs: A4 and C1 (as all three sceneries) and C6's CRIT DMG", () => {
    const sim = run('Pingmo Q W20', ['Pingmo'], { Pingmo: 6 })
    const [zither, second] = hitFrames(sim, 'Arbored Zithersong')
    expect(windows(sim, 'a4Panorama')[0]).toEqual(['on', BURST, BURST + 600])
    expect(windows(sim, 'c1Atk').slice(0, 2)).toEqual([
      ['3', BURST, BURST + sec(6)],
      ['2', BURST + sec(6), zither + 1 + sec(6)],
    ])
    expect(windows(sim, 'c6Cleansing')[0]).toEqual(['on', BURST, BURST + 180])
    // the first Zithersong and its Pavilion are within 6 s of the Burst's Lake Lotus: A4 again
    expect(windows(sim, 'a4Panorama').map(([, start]) => start)).toEqual([
      BURST,
      zither,
      zither + 1,
    ])
    expect(second).toBeGreaterThan(BURST + sec(6))
  })

  it('A1: each other Liyue member (at most 2) takes 0.4 s off the Enigma intervals', () => {
    const zither = (members: CharacterKey[]) =>
      hitFrames(run('Pingmo Q W20', members), 'Arbored Zithersong')
    const gap = (members: CharacterKey[]) => {
      const [a, b] = zither(members)
      return b - a
    }
    expect(gap(['Pingmo', 'Bennett'])).toBe(sec(3.4))
    expect(gap(['Pingmo', 'Xiao', 'Bennett'])).toBe(sec(3.0))
    expect(gap(['Pingmo', 'Xiao', 'Zhongli', 'Yelan'])).toBe(sec(2.6))
  })

  it('Cleansing: her stacks and, with Accord, the Enlightened members’ (C2: everyone’s), one per active NA/CA/plunge or off-field Skill/Burst hit', () => {
    const members: CharacterKey[] = ['Pingmo', 'Xiao', 'Bennett']
    const text = 'Pingmo Q -> Xiao N3 -> Bennett N2 W2'
    const c0 = run(text, members).hits
    // the Burst's 3 and a Lake Lotus's 1: Xiao's N1 (2 hits), N2 and N3
    expect(cleansed(c0, 'Xiao')).toBe(4)
    expect(cleansed(c0, 'Bennett')).toBe(0)
    // Pingmo off the field: her own Burst-DMG Enigma hits use her stacks
    expect(
      c0
        .filter((h) => h.characterKey === 'Pingmo' && h.tag === 'burst')
        .map((h) => [h.label, state(h, 'Pingmo.cleansing')])
    ).toEqual([
      ['Threefold Heart-Strings', ''],
      ['Lake Lotus', 'on'],
      ['Arbored Zithersong', 'on'],
      ['Mountain Pavilion', 'on'],
    ])
    const c2 = run(text, members, { Pingmo: 2 }).hits
    expect(cleansed(c2, 'Bennett')).toBeGreaterThan(0)
  })

  it('Cleansing holds at most 5 stacks', () => {
    // an Enlightened member whose Skill hits land off the field, all on one frame
    const probe: KitModel = {
      characterKey: 'Xiao',
      element: 'anemo',
      source: 'test',
      act(ctx) {
        for (let i = 0; i < 10; i++)
          ctx.hit(150, {
            path: ['skill', 'dmg'],
            tag: 'skill',
            element: 'anemo',
            label: 'Off-field probe',
          })
        return { frames: 1 }
      },
    }
    const sim = play('Pingmo Q W8 -> Xiao E -> Pingmo W3', ['Pingmo', 'Xiao'], {
      kits: { ...kitModels, Xiao: probe },
    })
    const probes = sim.hits.filter((h) => h.label === 'Off-field probe')
    // 3 at the Burst, 3 Zithersongs and their 2 Mountain Pavilions before them: 5, not 8
    const beforeProbes = (label: string) =>
      hitFrames(sim, label).filter((t) => t < probes[0].t)
    expect(beforeProbes('Arbored Zithersong')).toHaveLength(3)
    expect(beforeProbes('Mountain Pavilion')).toHaveLength(2)
    expect(cleansed(probes, 'Xiao')).toBe(5)
  })

  it('C1: 10% ATK per scenery manifested in the last 6 s (one stack each)', () => {
    const sim = run('Pingmo E -> Bennett E W4 N1 W6', ['Pingmo', 'Bennett'], {
      Pingmo: 1,
    })
    const [pavilion] = hitFrames(sim, 'Mountain Pavilion (Hydro)')
    const [lotus] = hitFrames(sim, 'Lake Lotus (Hydro)')
    expect(windows(sim, 'c1Atk').slice(0, 3)).toEqual([
      ['1', pavilion, lotus],
      ['2', lotus, pavilion + sec(6)],
      ['1', pavilion + sec(6), lotus + sec(6)],
    ])
  })

  it('C6: Hydro infusion and the NA DMG increase on her next 7 Normal Attack hits within 8 s of the Burst', () => {
    const sim = run('Pingmo Q N5 N5', ['Pingmo'], { Pingmo: 6 })
    const normals = sim.hits.filter((h) => h.tag === 'normal')
    expect(normals.map((h) => h.element)).toEqual([
      ...Array(7).fill('hydro'),
      ...Array(normals.length - 7).fill('physical'),
    ])
    expect(
      normals.map((h) => state(h, 'Pingmo.c6Burst')).filter(Boolean).length
    ).toBe(7)
  })

  it('C6: the infusion goes on for 0.5 s after the 7th hit, without its DMG increase', () => {
    const sim = run('Pingmo Q N3 D N3', ['Pingmo'], { Pingmo: 6 })
    const normals = sim.hits.filter((h) => h.tag === 'normal')
    expect(normals).toHaveLength(10)
    expect(normals[7].t - normals[6].t).toBeLessThan(30)
    expect(normals.map((h) => [h.element, state(h, 'Pingmo.c6Burst')])).toEqual(
      [...Array(7).fill(['hydro', 'on']), ...Array(3).fill(['hydro', ''])]
    )
  })

  it('attack data: her Skill and Burst hits apply Hydro with no ICD; Vista triggers and Enigma manifestations share one application per 1.5 s', () => {
    const sim = run('Pingmo E Q -> Bennett N5 N5 N5 N5', ['Pingmo', 'Bennett'])
    const applies = icdTracker()
    const own = hitsOf(sim, 'Pingmo').filter(
      (h) => h.element === 'hydro' && !h.path[0].startsWith('_')
    )
    const passed = own.map((h) => [h, applies(h)] as const)
    for (const [h, ok] of passed)
      if (h.path.join('.') === 'skill.dmg' && h.damage !== false)
        expect(ok).toBe(true)
    expect(
      passed.filter(([h]) => h.label === 'Threefold Heart-Strings')
    ).toEqual([[expect.anything(), true]])
    // (the gadget group: a new 90-frame window from the first hit after the last one ended)
    const gadget = passed.filter(([h]) => h.icd === 'gadget')
    let start = Number.NEGATIVE_INFINITY
    const expected = gadget.map(([h]) => {
      if (h.t - start < 89) return false
      start = h.t
      return true
    })
    expect(gadget.map(([, ok]) => ok)).toEqual(expected)
    expect(expected).toContain(false)
  })

  it("attack data: her Skill's and Burst's hits drop 5 particles, one drop per 12 s between them", () => {
    expect(energyCalcData.Pingmo?.skills[0].particles).toBe(5)
    const drops = (sim: ReturnType<typeof play>) =>
      hitsOf(sim, 'Pingmo', '_marker.particles').map((h) => h.t)
    expect(drops(run('Pingmo E Q W20', ['Pingmo']))).toEqual([SKILL])
    const apart = run('Pingmo E W12.5 Q W20', ['Pingmo'])
    expect(drops(apart)).toEqual([
      SKILL,
      hitFrames(apart, 'Threefold Heart-Strings')[0],
    ])
    const burstFirst = run('Pingmo Q W90f E W20', ['Pingmo'])
    expect(drops(burstFirst)).toEqual([BURST])
  })
})
