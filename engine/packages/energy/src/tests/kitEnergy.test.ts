/**
 * Kits whose Energy needs its own rules (Beidou's counter, Diona's particles, Mavuika's Fighting
 * Spirit and forms), played and counted as the ER calculator counts them.
 */

import {
  energyCalcData,
  parseRotation,
  simulateRotation,
  simulateRotationSamples,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { energyFromRotation } from '../rotationEnergy'

/**
 * Beidou's Tidecaller with Polaris (the game files' Charge_Timer: a stack every 0.8 s of holding):
 * "hE[stacks=1]" holds for 1 stack, "hE" for 2; each stack held is the hit's DMG Bonus, a particle,
 * 4 s off the Skill CD and 8 Energy (once per 15 s); A4 from a release at 2 stacks
 */
describe('Beidou: Polaris stacks', () => {
  const run = (
    text: string,
    members: CharacterKey[] = ['Beidou'],
    options: { repeats?: number; keep?: 'all' | 'last2' } = {}
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: {},
      repeats: options.repeats ?? 1,
      keep: options.keep ?? 'all',
    })
  const skillHits = (sim: ReturnType<typeof run>) =>
    sim.hits
      .filter((h) => h.characterKey === 'Beidou' && h.path[0] === 'skill')
      .map((h) => [h.path[1], h.t])
  const starts = (sim: ReturnType<typeof run>) =>
    sim.actions.map((a) => [a.text, a.start])
  const a4 = (sim: ReturnType<typeof run>) =>
    sim.buffWindows
      .filter((b) => b.path[0] === 'Beidou' && b.path[1] === 'Ascension4')
      .map((b) => b.start)

  it('reads hE[stacks=N] for her held Skill only, 1 to 2', () => {
    const beidou = [{ characterKey: 'Beidou' as const, name: 'Beidou' }]
    const actions = (text: string) =>
      parseRotation(text, beidou).steps[0].actions
    expect(actions('Beidou hE[stacks=1] hE hE[stacks=2]?/N2')).toEqual([
      { kind: 'skill', hold: true, stacks: 1, text: 'hE[stacks=1]' },
      { kind: 'skill', hold: true, text: 'hE' },
      {
        kind: 'skill',
        hold: true,
        stacks: 2,
        text: 'hE[stacks=2]?/N2',
        optional: true,
        otherwise: [{ kind: 'normal', count: 2, text: 'N2' }],
      },
    ])
    const warned = (
      text: string,
      members: Parameters<typeof parseRotation>[1] = beidou
    ) => parseRotation(text, members).warnings
    expect(warned('Beidou E[stacks=1]')).toEqual([
      'Beidou: "E[stacks=1]": stacks come from holding, write hE[stacks=1] (played as a tap)',
    ])
    expect(warned('Beidou hE[stacks=3]')).toEqual([
      'Beidou: "hE[stacks=3]": 1 to 2 stacks (played as hE, 2 stacks)',
    ])
    expect(
      warned('Fischl hE[stacks=1]', [
        { characterKey: 'Fischl', name: 'Fischl' },
      ])
    ).toEqual([
      'Fischl: "hE[stacks=1]": only Beidou\'s held Skill has stacks (played without them)',
    ])
  })

  it('holds 0.8 s a stack: the hit, its DMG Bonus and the Skill CD Polaris cuts', () => {
    // (tap: the base hit at 23 frames, the next Skill after the 7.5 s CD from frame 4)
    const tap = run('Beidou E E')
    expect(skillHits(tap)).toEqual([
      ['baseDmg', 23],
      ['baseDmg', 477],
    ])
    expect(starts(tap)).toEqual([
      ['E', 0],
      ['E', 454],
    ])
    // (1 stack: released at 48 frames; 4 s off the CD)
    const one = run('Beidou hE[stacks=1] E')
    expect(skillHits(one)).toEqual([
      ['dmgOneHit', 71],
      ['baseDmg', 285],
    ])
    expect(starts(one)[1]).toEqual(['E', 48 + 4 + 450 - 240])
    // (2 stacks: released at 96 frames; 8 s off a 7.5 s CD, so it is ready at once)
    const two = run('Beidou hE E')
    expect(skillHits(two)[0]).toEqual(['dmgTwoHits', 119])
    expect(starts(two)[1]).toEqual(['E', 96 + 45 + 13])
  })

  it('a tap that parries: its DMG Bonus at the tap’s timing, without Polaris', () => {
    const one = run('Beidou E[counter=1] E')
    expect(skillHits(one)).toEqual([
      ['dmgOneHit', 23],
      ['baseDmg', 477],
    ])
    expect(one.hits.some((h) => h.path[1] === 'flatEnergy')).toBe(false)
    expect(skillHits(run('Beidou E[counter=2]'))).toEqual([['dmgTwoHits', 23]])
    expect(a4(run('Beidou E[counter=2]'))).toEqual([0])
    const beidou = [{ characterKey: 'Beidou' as const, name: 'Beidou' }]
    const warned = (text: string) => parseRotation(text, beidou).warnings
    expect(warned('Beidou E[counter=1] E[counter=2]? E[counter=0]')).toEqual([])
    expect(warned('Beidou E[counter=3]')).toEqual([
      'Beidou: "E[counter=3]": 0 to 2 hits (played as a tap without any)',
    ])
    expect(warned('Beidou hE[counter=1]')).toEqual([
      'Beidou: "hE[counter=1]": a parry is a tap, write E[counter=1] (played as a full hold)',
    ])
  })

  it('A4 only at the maximum bonus, from the release', () => {
    expect(a4(run('Beidou hE'))).toEqual([96])
    expect(a4(run('Beidou hE[stacks=1]'))).toEqual([])
    expect(a4(run('Beidou E'))).toEqual([])
  })

  it('Polaris once per 15 s: a second hold within it keeps its CD', () => {
    const sim = run('Beidou hE E hE[stacks=1] E')
    const polaris = sim.hits.filter((h) => h.path[1] === 'flatEnergy')
    expect(polaris.map((h) => [h.t, h.path[2]])).toEqual([[119, '16']])
    const [, , third, fourth] = starts(sim)
    expect((fourth[1] as number) - (third[1] as number)).toBe(48 + 4 + 450)
  })

  it('the ER calculator: particles by stacks, Polaris Energy as bonus energy', () => {
    const team: CharacterKey[] = ['Beidou', 'Fischl']
    const energyOf = (skill: string) => {
      const energy = energyFromRotation(
        run(`Beidou ${skill} Q -> Fischl E W15`, team, {
          repeats: 4,
          keep: 'last2',
        }),
        team,
        2
      ).members.Beidou!
      return {
        option: energyCalcData.Beidou!.skills[energy.skillMode!].label,
        flat: energy.flatEnergy ?? 0,
      }
    }
    expect(energyOf('E')).toEqual({ option: '0 stacks', flat: 0 })
    expect(energyOf('hE[stacks=1]')).toEqual({ option: '1 stack', flat: 8 })
    expect(energyOf('hE')).toEqual({ option: 'Perfect', flat: 16 })
  })
})

/**
 * Diona's C1: 15 flat Energy when Signature Mix ends (kqmsim/gcsim burst.go, 58 + 750 frames), as
 * the ER calculator's bonus energy. (Revelation's paws follow kqmsim, the reference for the
 * Stellar kits: rotationCynoDionaYae.test.ts.)
 */
describe('Diona', () => {
  const run = (
    text: string,
    members: CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>> = {},
    options: { repeats?: number; keep?: 'all' | 'last2' } = {}
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations,
      repeats: options.repeats ?? 1,
      keep: options.keep ?? 'all',
    })

  it('C1: 15 flat Energy when Signature Mix ends, in the ER calculator', () => {
    const c1 = run('Diona Q W14', ['Diona'], { Diona: 1 })
    expect(
      c1.hits
        .filter((h) => h.path[0] === '_marker' && h.path[1] === 'flatEnergy')
        .map((h) => [h.t, h.path[2]])
    ).toEqual([[808, '15']])
    const team: CharacterKey[] = ['Diona', 'Fischl']
    const flat = (cons: number) =>
      energyFromRotation(
        run(
          'Diona hE Q -> Fischl E W15',
          team,
          { Diona: cons },
          {
            repeats: 4,
            keep: 'last2',
          }
        ),
        team,
        2,
        { Diona: cons }
      ).members.Diona!.flatEnergy ?? 0
    expect(flat(0)).toBe(0)
    expect(flat(1)).toBe(15)
  })
})

describe('Mavuika', () => {
  const members: CharacterKey[] = ['Mavuika', 'Bennett']
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Mavuika: 'pyro', Bennett: 'pyro' },
      constellations: { Mavuika: cons },
      repeats: 1,
      keep: 'all',
    })

  /** The state of one of Mavuika's conditionals at frame t */
  const stateAt = (
    sim: ReturnType<typeof run>,
    cond: string,
    t: number
  ): string =>
    sim.buffWindows
      .filter(
        (w) =>
          w.owner === 'Mavuika' &&
          w.path.join('.') === `Mavuika.${cond}` &&
          w.start <= t &&
          t < w.end
      )
      .map((w) => w.value)
      .at(-1) ?? ''

  describe('Mavuika', () => {
    it('deals C6’s 200% Flamestrider crash in Ring form and the 500% Scorching Ring in Flamestrider form', () => {
      const ring = run('Mavuika E W5', 6).hits.filter(
        (h) => h.path[0] === 'constellation6'
      )
      expect(ring.length).toBeGreaterThan(0)
      expect(ring.every((h) => h.path[1] === 'flamestriderDmg')).toBe(true)
      const bike = run('Mavuika hE W5', 6).hits.filter(
        (h) => h.path[0] === 'constellation6'
      )
      expect(bike.length).toBeGreaterThan(0)
      expect(bike.every((h) => h.path[1] === 'ringDmg')).toBe(true)
    })

    it('keeps C1’s ATK on while she gains Fighting Spirit, and C2’s Ring shred only in Ring form', () => {
      const sim = run('Mavuika E W3', 2)
      const tick = sim.hits.find(
        (h) => h.label === 'Rings of Searing Radiance'
      )!
      expect(stateAt(sim, 'c1GainSpirit', tick.t)).toBe('on')
      expect(stateAt(sim, 'c2RingForm', tick.t)).toBe('on')
      const bike = run('Mavuika hE N2 W1', 2)
      const hit = bike.hits.find((h) => h.label === 'Flamestrider N1')!
      expect(stateAt(bike, 'c2RingForm', hit.t)).toBe('')
    })

    it('turns the Flamestrider back into the Ring when she leaves the field', () => {
      const sim = run('Mavuika hE N1 -> Bennett E W4', 0)
      const swap = sim.actions.find((a) => a.characterKey === 'Bennett')!.start
      expect(
        sim.hits.some(
          (h) => h.label === 'Rings of Searing Radiance' && h.t > swap
        )
      ).toBe(true)
    })
  })

  describe('Mavuika against kqmsim (Mavuika / Citlali / Iansan / Nicole, 2026-11-16)', () => {
    const team: CharacterKey[] = ['Mavuika', 'Citlali', 'Iansan', 'Nicole']
    const play = (gear = {}) =>
      simulateRotation({
        rotation: parseRotation(
          'Citlali E Q -> Iansan E Q -> Nicole E Q -> Mavuika E Q N4 N4 N4 N4 N4 -> Citlali',
          team.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members: team,
        elements: {
          Mavuika: 'pyro',
          Citlali: 'cryo',
          Iansan: 'electro',
          Nicole: 'pyro',
        },
        constellations: {},
        gear,
        repeats: 4,
        keep: 'all',
      })
    it('keeps the Crucible on her own clock: her hitlag lengthens it, so the Ring she leaves behind still hits', () => {
      // (kqmsim: the Ring's hit 2 s after each swap out of the Flamestrider, frames 1446, 2771, 4096)
      const rings = play()
        .hits.filter((h) => h.label === 'Rings of Searing Radiance')
        .map((h) => h.t)
      expect(rings.length).toBe(3)
      for (const [i, t] of [1446, 2771, 4096].entries())
        expect(Math.abs(rings[i] - t)).toBeLessThanOrEqual(2)
    })
    it('A Thousand Blazing Suns: its Nightsoul boost is on for her hits in the blessing only', () => {
      const sim = play({ Mavuika: { weapon: 'AThousandBlazingSuns' } })
      const boosted = sim.buffWindows.filter(
        (w) =>
          w.path.join('.') === 'AThousandBlazingSuns.nightsoul' &&
          w.value === 'on' &&
          w.end > w.start &&
          // (not a hit on the run's last frame: outside the counted span)
          w.start < sim.start + sim.frames
      )
      expect(boosted.length).toBeGreaterThan(10)
      // (each on the frame of one of her own hits)
      for (const w of boosted)
        expect(
          sim.hits.some(
            (h) =>
              h.characterKey === 'Mavuika' &&
              h.t === w.start &&
              !h.path[0].startsWith('_')
          )
        ).toBe(true)
      // (off the field too: the Ring left behind hits while she is still in the blessing)
      const rings = sim.hits.filter(
        (h) => h.label === 'Rings of Searing Radiance'
      )
      expect(rings.length).toBeGreaterThan(0)
      for (const h of rings)
        expect(boosted.some((w) => w.start === h.t)).toBe(true)
    })
  })

  describe("Mavuika's held Flamestrider Charged Attack in KQM's notation (C3FD C3FD CF)", () => {
    const team: CharacterKey[] = ['Mavuika', 'Citlali', 'Iansan', 'Nicole']
    const names = team.map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    const text =
      'Nicole E -> Iansan E CA Q -> Citlali E Q -> Mavuika E CA Q C3FD C3FD CF -> Nicole'
    it('reads C<n> as spins and F as the finisher, for Mavuika only', () => {
      const parsed = parseRotation(text, names)
      expect(parsed.warnings).toEqual([])
      const mavuika = parsed.steps.find((s) => s.characterKey === 'Mavuika')!
      expect(
        mavuika.actions.map((a) => [a.kind, a.spins, a.final ?? false])
      ).toEqual([
        ['skill', undefined, false],
        ['charged', undefined, false],
        ['burst', undefined, false],
        ['charged', 3, true],
        ['dash', undefined, false],
        ['charged', 3, true],
        ['dash', undefined, false],
        ['charged', 1, true],
      ])
      const other = parseRotation('Iansan C3F', names)
      expect(other.warnings[0]).toMatch(
        /Mavuika's Flamestrider Charged Attack only/
      )
      expect(other.steps[0].actions[0].spins).toBeUndefined()
    })
    it('hits every 42 frames of a spin and dashes after the finisher hitlag', () => {
      const sim = simulateRotation({
        rotation: parseRotation(text, names),
        members: team,
        elements: {
          Mavuika: 'pyro',
          Citlali: 'cryo',
          Iansan: 'electro',
          Nicole: 'pyro',
        },
        constellations: {},
        repeats: 2,
        keep: 'all',
      })
      const charged = sim.hits
        .filter(
          (h) =>
            h.characterKey === 'Mavuika' &&
            h.label?.startsWith('Flamestrider Charged Attack') &&
            h.t < 1150
        )
        .sort((a, b) => a.t - b.t)
      const cyclic = charged.filter((h) => h.label!.endsWith('(Cyclic)'))
      const final = charged.filter((h) => h.label!.endsWith('(Final)'))
      // (3 + 3 + 1 spins, 3 finishers: none cancelled)
      expect(cyclic.length).toBe(7)
      expect(final.length).toBe(3)
      expect(cyclic[1].t - cyclic[0].t).toBe(42)
      expect(cyclic[2].t - cyclic[1].t).toBe(42)
      const dashes = (sim.actions ?? []).filter(
        (a) => a.characterKey === 'Mavuika' && a.text === 'D'
      )
      expect(dashes[0].start - final[0].t).toBe(3)
    })

    it('counts an ending finisher inside its own rotation on the opener and repeat', () => {
      const sim = simulateRotation({
        rotation: parseRotation('Mavuika hE C3F', [
          { characterKey: 'Mavuika', name: 'Mavuika' },
        ]),
        members: ['Mavuika'],
        elements: { Mavuika: 'pyro' },
        constellations: {},
        repeats: 2,
        keep: 'all',
      })
      const finals = sim.hits.filter(
        (h) => h.label === 'Flamestrider Charged Attack (Final)'
      )
      expect(finals).toHaveLength(2)
      for (const [i, start] of sim.rotationStarts!.entries()) {
        expect(finals[i].t).toBeGreaterThanOrEqual(start)
        expect(finals[i].t).toBeLessThan(start + sim.rotationFrames![i])
      }
    })

    it('uses full finisher recovery before starting another Charged Attack', () => {
      const sim = run('Mavuika hE CF C', 0)
      const final = sim.hits.find(
        (h) => h.label === 'Flamestrider Charged Attack (Final)'
      )!
      const next = sim.actions.find((a) => a.text === 'C')!
      expect(next.start - final.t).toBe(32)
    })
  })

  describe('Mavuika Skill recast (form switch), cancelled CA finishers, and Citlali Melt combos', () => {
    it('recasts E during Nightsoul’s Blessing while E is on CD to switch Ring <-> Flamestrider without damage, particles, or a 15 s stall', () => {
      // E enters Ring (15 s CD); E at frame 19 recasts to Flamestrider (13 f into CA, 60 f recast CD);
      // C -> Q cancels the unreached Finisher; second recast switches back to Ring.
      const sim = run('Mavuika E E C Q W2 E W3', 2)
      const skills = sim.actions.filter(
        (a) => a.characterKey === 'Mavuika' && a.text === 'E'
      )
      expect(skills.length).toBe(3)
      expect(skills[0].variant).toBeUndefined()
      expect(skills[1].variant?.key).toBe('recastBike')
      expect(skills[1].frames).toBe(13)
      expect(skills[2].variant?.key).toBe('recastRing')
      // No 15 s cooldown stall on either recast
      expect(sim.stalls).toEqual({})
      // Only the initial E deals skill damage and produces particles (5 Pyro, 1 use)
      const skillDmg = sim.hits.filter(
        (h) =>
          h.characterKey === 'Mavuika' && h.path.join('.') === 'skill.skillDmg'
      )
      expect(skillDmg).toHaveLength(1)
      const energy = energyFromRotation(sim, members, 1, { Mavuika: 2 })
      expect(energy.members.Mavuika!.skillUses).toBe(1)
      // C2 Ring shred turns off when switching to Bike and turns back on when switching to Ring
      expect(stateAt(sim, 'c2RingForm', skills[1].start - 1)).toBe('on')
      expect(stateAt(sim, 'c2RingForm', skills[1].start + 1)).toBe('')
      expect(stateAt(sim, 'c2RingForm', skills[2].start + 1)).toBe('on')
      // Cancelled C before Q must NOT fire a phantom Finisher during Q
      const finals = sim.hits.filter(
        (h) => h.label === 'Flamestrider Charged Attack (Final)'
      )
      expect(finals).toHaveLength(0)
    })

    it('respects the 60-frame skillRecast cooldown between consecutive form switches', () => {
      const sim = run('Mavuika E E E', 0)
      const skills = sim.actions.filter(
        (a) => a.characterKey === 'Mavuika' && a.text === 'E'
      )
      expect(skills).toHaveLength(3)
      expect(skills[1].variant?.key).toBe('recastBike')
      expect(skills[2].variant?.key).toBe('recastRing')
      expect(skills[2].start - skills[1].start).toBe(60)
    })

    it('uses 6 f dash charge-cancel after CD/C3F/CF and 20 f inside CDC lockout (C2D)', () => {
      const cdc = run('Mavuika hE C D C', 0)
      const cdcDash = cdc.actions.find((a) => a.text === 'D')!
      expect(cdcDash.frames).toBe(6)
      const c2d = run('Mavuika hE C2 D C2', 0)
      const c2dDash = c2d.actions.find((a) => a.text === 'D')!
      expect(c2dDash.frames).toBe(20)
    })

    it('Melts Sunfell Slice and 5 Flamestrider Charged Attacks in Citlali Melt teams with Skill recast', () => {
      const team: CharacterKey[] = ['Mavuika', 'Citlali', 'Xilonen', 'Bennett']
      const names = team.map((characterKey) => ({
        characterKey,
        name: characterKey,
      }))
      const text =
        'Mavuika E -> Bennett E -> Xilonen E N2 -> Bennett Q -> Citlali E Q N1 -> Mavuika E C Q CD C3F D CF D CF D CD C2 D -> Mavuika'
      const sim = simulateRotationSamples({
        rotation: parseRotation(text, names),
        members: team,
        elements: {
          Mavuika: 'pyro',
          Citlali: 'cryo',
          Xilonen: 'geo',
          Bennett: 'pyro',
        },
        constellations: { Mavuika: 2, Bennett: 6 },
        repeats: 4,
        keep: 'last2',
      })
      const samples = sim.samples ?? [{ probability: 1, result: sim }]
      const avg = (fn: (r: typeof sim) => number) =>
        samples.reduce((sum, s) => sum + s.probability * fn(s.result), 0) / 2
      // ~18.5 s with no cooldown stalls (previously stretched to 30.6 s without recast): only the
      // last dash waits, the third in a row
      expect(sim.frames / 120).toBeLessThan(18.6)
      expect(sim.stalls).toEqual({ 'Mavuika D': 46 })
      // Sunfell Slice + 2 Cyclic + 3 Final Charged Attacks Melt across all Citlali Skull samples
      expect(
        avg(
          (r) =>
            r.hits.filter(
              (h) =>
                h.characterKey === 'Mavuika' &&
                h.label === 'Sunfell Slice' &&
                h.reaction === 'melt'
            ).length
        )
      ).toBeCloseTo(1, 2)
      expect(
        avg(
          (r) =>
            r.hits.filter(
              (h) =>
                h.characterKey === 'Mavuika' &&
                h.label?.startsWith('Flamestrider Charged Attack') &&
                h.reaction === 'melt'
            ).length
        )
      ).toBeCloseTo(5, 2)
    })
  })
})
