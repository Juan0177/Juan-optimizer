import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { rotationRandom } from '../../random'
import {
  rotationAttacks,
  rotationBuffDefaults,
  sampledAttacks,
} from '../../rotationAttacks'
import { simulateRotationSamples } from '../../rotationSamples'
import { simulateRotation } from '../../simulate'
import type { SimulationResult } from '../../simulationTypes'
import type { SimHit } from '../../types'
import { defineKit } from '../../types'
import { playsAs, WornGear } from '../../wornGear'

describe('sampled plays (random hits and procs)', () => {
  it('repeats the same random stream for a seed while separating independent sample streams', () => {
    const first = rotationRandom(100)
    const second = rotationRandom(100)
    const other = rotationRandom(101)
    const sequence = Array.from({ length: 20 }, () => first())
    expect(sequence).toEqual(Array.from({ length: 20 }, () => second()))
    expect(sequence).not.toEqual(Array.from({ length: 20 }, () => other()))
    expect(sequence.every((n) => n >= 0 && n < 1)).toBe(true)
  })

  const probe = defineKit({
    characterKey: 'Mona',
    element: 'hydro',
    source: 'test',
    init: () => ({ pyro: false }),
    onStart(c, s) {
      s.pyro = c.random() < 0.5
      if (s.pyro) {
        c.buff('Mona', ['Mona', 'Omen'], 'on', 0, 100)
        c.hit(0, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'none',
          label: 'Optional Pyro',
        })
      }
      c.hit(10, {
        path: ['charged', 'dmg'],
        tag: 'charged',
        element: 'hydro',
        applies: true,
        icd: 'none',
        label: 'Hydro after optional Pyro',
      })
    },
    act: (_c, s) => ({ frames: s.pyro ? 20 : 40 }),
  })
  const options = {
    rotation: parseRotation('Mona E W1', [
      { characterKey: 'Mona', name: 'Mona' },
    ]),
    members: ['Mona'] as const,
    elements: { Mona: 'hydro' as const },
    constellations: {},
    kits: { Mona: probe },
    repeats: 1,
    keep: 'all' as const,
  }

  it('plays only the first of the samples when no more is asked for, as it is among all of them', () => {
    const input = { ...options, members: [...options.members] }
    const { samples } = simulateRotationSamples(input, 8)
    expect(samples).toHaveLength(8)
    const alone = simulateRotationSamples({ ...input, firstOnly: true }, 8)
    expect(alone.samples).toBeUndefined()
    expect(alone.hits).toEqual(samples![0].result.hits)
    expect(alone.frames).toBe(samples![0].result.frames)
  })

  it.each([
    [5, true],
    [1, false],
  ])('has a Sacrificial weapon’s resets fall as they most likely do in a play of one sample (R%i)', (refinement, resets) => {
    const input = {
      ...options,
      members: ['Mona' as const, 'Sucrose' as const],
      kits: { ...kitModels, Mona: probe },
      elements: { Mona: 'hydro' as const, Sucrose: 'anemo' as const },
      rotation: parseRotation('Mona N1 -> Sucrose E E', [
        { characterKey: 'Mona', name: 'Mona' },
        { characterKey: 'Sucrose', name: 'Sucrose' },
      ]),
      gear: {
        Sucrose: { weapon: 'SacrificialFragments' as const, refinement },
      },
    }
    const frames = (sacrificial?: boolean) =>
      simulateRotationSamples({ ...input, sacrificial, firstOnly: true }, 8)
        .frames
    expect(frames() < frames(false)).toBe(resets)
  })

  describe('Sacrificial resets', () => {
    const xingqiu = (text: string, refinement: number, repeats = 1) => ({
      rotation: parseRotation(text, [
        { characterKey: 'Xingqiu', name: 'Xingqiu' },
      ]),
      members: ['Xingqiu' as const],
      elements: { Xingqiu: 'hydro' as const },
      constellations: {},
      gear: { Xingqiu: { weapon: 'SacrificialSword' as const, refinement } },
      repeats,
      keep: 'all' as const,
    })
    const average = (
      sim: SimulationResult,
      of: (result: SimulationResult) => number
    ) =>
      (sim.samples ?? [{ probability: 1, result: sim }]).reduce(
        (sum, s) => sum + s.probability * of(s.result),
        0
      )

    it.each([
      [1, 0.4],
      [3, 0.6],
      [5, 0.8],
    ])('plays the ways they can fall by their exact chances at R%i', (r, p) => {
      const sim = simulateRotationSamples(xingqiu('Xingqiu E E?', r))
      expect(sim.samples).toHaveLength(2)
      // (two hits, each with its own roll)
      expect(
        average(sim, (s) => Number(s.optionalSkills?.[0]?.played))
      ).toBeCloseTo(1 - (1 - p) ** 2, 12)
    })

    it('gives the average of every roll there is, in fewer plays', () => {
      const input = xingqiu('Xingqiu E E? W12 E? N3 E?', 3, 3)
      const chance = 0.6
      let plays = 0
      const all = { frames: 0, skills: 0, chance: 0 }
      const walk = (rolls: boolean[], weight: number) => {
        let asked = 0
        const result = simulateRotation({
          ...input,
          sacrificialRandom: () => (rolls[asked++] === false ? 0.99 : 0),
        })
        if (asked > rolls.length) {
          walk([...rolls, true], weight * chance)
          walk([...rolls, false], weight * (1 - chance))
          return
        }
        plays++
        all.chance += weight
        all.frames += weight * result.frames
        all.skills += weight * result.skillUses!.length
      }
      walk([], 1)
      expect(all.chance).toBeCloseTo(1, 12)
      const sim = simulateRotationSamples(input)
      expect(sim.samples!.length).toBeGreaterThan(2)
      expect(sim.samples!.length).toBeLessThan(plays / 2)
      expect(average(sim, () => 1)).toBeCloseTo(1, 12)
      expect(average(sim, (s) => s.frames) / all.frames).toBeCloseTo(1, 2)
      expect(average(sim, (s) => s.skillUses!.length) / all.skills).toBeCloseTo(
        1,
        2
      )
    })

    it.each([
      ['Xingqiu E E? W21', 1],
      ['Xingqiu E E? W21', 3],
      ['Xingqiu E E? W19', 3],
    ])('plays few ways, evenly drawn, where every rotation asks for one: %s at R%i', (text, refinement) => {
      const input = xingqiu(text, refinement, 6)
      const all: { probability: number; result: SimulationResult }[] = []
      const walk = (picks: number[], probability: number) => {
        const asked: (readonly number[])[] = []
        const result = simulateRotation({
          ...input,
          pickReset: (chances) => picks[asked.push(chances) - 1] ?? 0,
        })
        if (asked.length === picks.length) all.push({ probability, result })
        else
          asked[picks.length].forEach((chance, i) =>
            walk([...picks, i], probability * chance)
          )
      }
      walk([], 1)
      const sim = simulateRotationSamples(input)
      expect(sim.samples!.length).toBeGreaterThan(6)
      expect(sim.samples!.length).toBeLessThan(all.length)
      const exact = { ...sim, samples: all }
      const played = (i: number) => (s: SimulationResult) =>
        Number(s.optionalSkills![i].played)
      const close = (of: (s: SimulationResult) => number, within: number) =>
        expect(Math.abs(average(sim, of) - average(exact, of))).toBeLessThan(
          within
        )
      close(() => 1, 1e-12)
      close((s) => s.frames / sim.frames, 0.002)
      close((s) => s.skillUses!.length / 12, 0.002)
      let apart = 0
      for (let i = 0; i < 6; i++) {
        close(played(i), 0.02)
        for (let j = 0; j < i; j++) {
          const both = (s: SimulationResult) => played(i)(s) * played(j)(s)
          apart += Math.abs(average(sim, both) - average(exact, both))
        }
      }
      expect(apart / 15).toBeLessThan(0.08)
    })

    it('plays once when no reset is noticed, as without the weapon', () => {
      const input = xingqiu('Xingqiu E W21', 5, 3)
      const { gear: _, ...bare } = input
      expect(simulateRotationSamples(input)).toEqual(simulateRotation(bare))
    })

    it('says which members it would play differently with one', () => {
      const members: CharacterKey[] = ['Xingqiu', 'Bennett']
      const answersOf = (text: string) => {
        const gear = WornGear.of({})
        simulateRotation({
          rotation: parseRotation(
            text,
            members.map((m) => ({ characterKey: m, name: m }))
          ),
          members,
          elements: { Xingqiu: 'hydro', Bennett: 'pyro' },
          constellations: {},
          gear,
          repeats: 2,
        })
        return gear.answers
      }
      const wearing = (weapon: string) => ({ Xingqiu: { weapon } })
      const quiet = answersOf('Xingqiu E W21 -> Bennett E')
      expect(playsAs(quiet, wearing('SacrificialSword'))).toBe(true)
      const heard = answersOf('Xingqiu E E? -> Bennett E W5')
      expect(playsAs(heard, wearing('SacrificialSword'))).toBe(false)
      expect(playsAs(heard, wearing('FavoniusSword'))).toBe(true)
      expect(playsAs(heard, { Bennett: { weapon: 'SacrificialSword' } })).toBe(
        true
      )
      // (what "E!" does is asked of the weapon at once)
      const assumed = answersOf('Xingqiu E W21 -> Bennett E W1 E!')
      expect(
        playsAs(assumed, { Bennett: { weapon: 'SacrificialSword' } })
      ).toBe(false)
    })

    it('adds samples to a random kit only when one is noticed', () => {
      const sampled = { ...probe, sampled: 8 }
      const run = (text: string) =>
        simulateRotationSamples({
          ...options,
          rotation: parseRotation(text, [
            { characterKey: 'Mona', name: 'Mona' },
            { characterKey: 'Xingqiu', name: 'Xingqiu' },
          ]),
          members: ['Mona', 'Xingqiu'],
          elements: { Mona: 'hydro', Xingqiu: 'hydro' },
          kits: { ...kitModels, Mona: sampled },
          gear: { Xingqiu: { weapon: 'SacrificialSword', refinement: 5 } },
        })
      expect(run('Mona E W1 -> Xingqiu E').samples).toHaveLength(8)
      const noticed = run('Mona E W1 -> Xingqiu E E?')
      expect(noticed.samples).toHaveLength(16)
      expect(
        average(noticed, (s) => Number(s.optionalSkills?.[0]?.played))
      ).toBeCloseTo(0.96, 1)
    })
  })

  it('keeps optional attacks and their reaction history inside independent complete samples', () => {
    const sim = simulateRotationSamples(
      { ...options, members: [...options.members] },
      32
    )
    const samples = sim.samples!
    expect(samples).toHaveLength(32)
    let pyroProbability = 0
    for (const { probability, result } of samples) {
      const pyro = result.hits.some((h) => h.label === 'Optional Pyro')
      const hydro = result.hits.find((h) => h.tag === 'charged')!
      expect(hydro.reaction).toBe(pyro ? 'vaporize' : undefined)
      expect(result.hits.every((h) => (h.weight ?? 1) === 1)).toBe(true)
      if (pyro) pyroProbability += probability
    }
    expect(pyroProbability).toBeGreaterThan(0)
    expect(pyroProbability).toBeLessThan(1)
    const attacks = rotationAttacks(sim, () => 'saved')!.Mona!
    const vape = attacks.filter((a) => a.reaction === 'vaporize')
    expect(vape.reduce((sum, a) => sum + a.hits, 0)).toBe(pyroProbability)
    expect(
      attacks
        .filter((a) => a.path[0] === 'charged')
        .reduce((sum, a) => sum + a.hits, 0)
    ).toBe(1)
    expect(
      vape.every((a) =>
        a.states?.some((s) => s.path[1] === 'Omen' && s.value === 'on')
      )
    ).toBe(true)
    expect(
      attacks
        .filter((a) => a.path[0] === 'charged' && !a.reaction)
        .every((a) =>
          a.limits?.some((s) => s.path[1] === 'Omen' && s.hits === 0)
        )
    ).toBe(true)
    expect(sim.frames).toBe(
      samples.reduce((sum, s) => sum + s.probability * s.result.frames, 0)
    )
    expect(rotationBuffDefaults(sim)).toContainEqual({
      owner: 'Mona',
      path: ['Mona', 'Omen'],
      value: 'on',
    })
  })

  it('reproduces the ensemble and declines shared mutable reaction state', () => {
    const input = { ...options, members: [...options.members] }
    expect(rotationAttacks(simulateRotationSamples(input, 8, 55))).toEqual(
      rotationAttacks(simulateRotationSamples(input, 8, 55))
    )
    expect(() =>
      simulateRotationSamples({ ...input, reactions: { onHit() {} } }, 8)
    ).toThrow('independent reaction')
    expect(() => simulateRotationSamples(input, 0)).toThrow(
      'between 1 and 1024'
    )
  })
})

describe('sampledAttacks', () => {
  const hit = (t: number, node: string, buffed = false): SimHit => ({
    t,
    characterKey: 'Illuga',
    path: ['skill', node],
    tag: 'skill',
    element: 'geo',
    label: node,
    ...(buffed && {
      states: [{ owner: 'Illuga', path: ['Illuga', 'burstSong'], value: 'on' }],
    }),
  })
  const play = (hits: SimHit[]): SimulationResult => ({
    frames: 120,
    start: 0,
    hits,
    buffWindows: [],
    countedBuffs: [],
    actions: [],
    notes: [],
    warnings: [],
    unsupported: [],
  })

  const first = play([hit(10, 'pressDmg'), hit(40, 'pressDmg')])
  const second = play([hit(12, 'pressDmg'), hit(50, 'holdDmg', true)])
  const sim: SimulationResult = {
    ...first,
    samples: [
      { probability: 0.75, result: first },
      { probability: 0.25, result: second },
    ],
  }

  it('lists the samples merged, as rotationAttacks does', () => {
    expect(sampledAttacks(sim).attacks).toEqual(rotationAttacks(sim))
  })

  it("points every sample's hits at its attack in the merged list", () => {
    const { attacks, hitAttacks } = sampledAttacks(sim)
    const attackOf = (h: SimHit) => {
      const at = hitAttacks.get(h)
      return at && attacks[at.characterKey]?.[at.index]
    }
    for (const h of [...first.hits, ...second.hits])
      expect(attackOf(h)?.path).toEqual(h.path)
    // the press hits of both samples are one attack: 2 × 0.75 + 1 × 0.25
    expect(attackOf(first.hits[0])).toBe(attackOf(second.hits[0]))
    expect(attackOf(first.hits[0])?.hits).toBeCloseTo(1.75)
    // the hold hit only the second sample has: its own attack, 1 × 0.25
    expect(attackOf(second.hits[1])?.hits).toBeCloseTo(0.25)
  })

  it('maps a play without samples hit by hit', () => {
    const { attacks, hitAttacks } = sampledAttacks(first)
    expect(attacks).toEqual(rotationAttacks(first))
    expect(hitAttacks.size).toBe(2)
  })
})
