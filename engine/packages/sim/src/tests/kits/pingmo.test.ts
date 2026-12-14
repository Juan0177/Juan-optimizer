/**
 * Pingmo (7.4 beta) played by the simulator: no reference sim has her yet, so these check the kit
 * against the beta text (CHS) and the assumptions written in `kits/Pingmo.ts` (Shenhe's frames).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { energyCalcData } from '../../energyCalcData'
import { kitModels } from '../../kits'
import { icdTracker } from '../../reactionIcd'
import type { KitModel, SimHit } from '../../types'
import { type Cons, hitFrames, hitsOf, play } from '../kit'

const p = allStats.char.skillParam.Pingmo
const sec = (s: number) => Math.round(s * 60)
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

describe('Pingmo', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('makes an Enigma as the Skill realm appears: its own hit manifests a Mountain Pavilion (Hydro, no DMG), the next one waits 3.2 s', () => {
    const sim = run('Pingmo E -> Bennett N5 N5', ['Pingmo', 'Bennett'])
    expect(hitFrames(sim, 'Sanctifying Strains')).toEqual([4])
    const pavilion = sim.hits.find(
      (h) => h.label === 'Mountain Pavilion (Hydro)'
    )!
    expect([pavilion.t, pavilion.element, pavilion.damage]).toEqual([
      5,
      'hydro',
      false,
    ])
    // Lake Lotus on the first active Normal Attack hit after the next Enigma (4 + 192), then
    // after both its 3 s CD and another Enigma
    const normals = sim.hits.filter((h) => h.characterKey === 'Bennett')
    const firstAfter = (t: number) => normals.find((h) => h.t >= t)!.t
    const lotus = hitFrames(sim, 'Lake Lotus (Hydro)')
    expect(lotus[0]).toBe(firstAfter(4 + sec(p.skill[5][0])) + 1)
    expect(lotus[1]).toBe(
      firstAfter(Math.max(lotus[0] - 1 + sec(3), 4 + 2 * sec(p.skill[5][0]))) +
        1
    )
  })

  it('Burst: an Epiphany realm whose Enigmas deal Burst DMG, an Arbored Zithersong every 3.4 s for 20 s, Preserved Panorama on the cast', () => {
    const sim = run('Pingmo Q W20', ['Pingmo'])
    expect(hitFrames(sim, 'Threefold Heart-Strings')).toEqual([78])
    // its own hit takes the realm's first Enigma (a Burst hit by a party member)
    expect(hitFrames(sim, 'Mountain Pavilion')).toEqual([79])
    const every = sec(p.burst[6][0])
    expect(hitFrames(sim, 'Arbored Zithersong')).toEqual(
      [1, 2, 3, 4, 5].map((k) => 78 + k * every + 1)
    )
    expect(
      sim.hits.find((h) => h.label === 'Arbored Zithersong')?.path
    ).toEqual(['burst', 'zitherDmg'])
    // A4: the cast counts as all three sceneries; then a manifestation within 6 s of all three
    expect(windows(sim, 'a4Panorama')).toEqual([
      ['on', 0, 600],
      ['on', 79, 679],
      ['on', 283, 883],
    ])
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
    const text = 'Pingmo Q -> Xiao N3 -> Bennett N3'
    const c0 = run(text, members).hits
    // the Burst's 3 and its Mountain Pavilion's 1: Xiao's N1 (2 hits), N2 and N3
    expect(cleansed(c0, 'Xiao')).toBe(4)
    expect(cleansed(c0, 'Bennett')).toBe(0)
    // Pingmo off the field: her own Burst-DMG Enigma hits use her stacks
    expect(
      c0
        .filter((h) => h.characterKey === 'Pingmo' && h.tag === 'burst')
        .map((h) => [h.label, state(h, 'Pingmo.cleansing')])
    ).toEqual([
      ['Threefold Heart-Strings', ''],
      ['Mountain Pavilion', ''],
      ['Arbored Zithersong', 'on'],
      ['Lake Lotus', 'on'],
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
    // 3 + 1 (Pavilion) at the Burst, + 3 Zithersongs before them: 5 (not 7); the first probe hit
    // manifests a Mountain Pavilion: one more
    expect(
      hitFrames(sim, 'Arbored Zithersong').filter((t) => t < probes[0].t)
    ).toHaveLength(3)
    expect(cleansed(probes, 'Xiao')).toBe(6)
  })

  it('C1: 10% ATK per scenery manifested in the last 6 s (one stack each)', () => {
    const sim = run('Pingmo E -> Bennett N5 N5', ['Pingmo', 'Bennett'], {
      Pingmo: 1,
    })
    const lotus = hitFrames(sim, 'Lake Lotus (Hydro)')[0]
    expect(windows(sim, 'c1Atk').slice(0, 2)).toEqual([
      ['1', 5, lotus],
      ['2', lotus, 5 + sec(6)],
    ])
  })

  it('C6: Hydro infusion and the NA DMG increase on her next 7 Normal Attack hits within 8 s of the Burst; CRIT DMG 3 s after each Cleansing gain', () => {
    const sim = run('Pingmo Q N5 N5', ['Pingmo'], { Pingmo: 6 })
    const normals = sim.hits.filter((h) => h.tag === 'normal')
    expect(normals.map((h) => h.element)).toEqual([
      ...Array(7).fill('hydro'),
      ...Array(normals.length - 7).fill('physical'),
    ])
    expect(
      normals.map((h) => state(h, 'Pingmo.c6Burst')).filter(Boolean).length
    ).toBe(7)
    expect(windows(sim, 'c6Cleansing')[0]).toEqual(['on', 79, 79 + 180])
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
    expect(drops(run('Pingmo E Q W20', ['Pingmo']))).toEqual([4])
    const apart = run('Pingmo E W12.5 Q W20', ['Pingmo'])
    expect(drops(apart)).toEqual([
      4,
      hitFrames(apart, 'Threefold Heart-Strings')[0],
    ])
    const burstFirst = run('Pingmo Q W90f E W20', ['Pingmo'])
    expect(drops(burstFirst)).toEqual([78])
  })
})
