/**
 * Kits that drain HP or read their own HP, on tracked HP (`sim/src/health.ts`): Hu Tao, Xiao,
 * Lynette, Kuki Shinobu, Neuvillette, Lyney and Wriothesley, against the game text and kqmsim.
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { SimulationResult } from '../../simulationTypes'
import type { HpChange, KitModel, RotationCalculation } from '../../types'
import { play } from '../kit'

/** 20000 Max HP, no other stats, every sheet value 3000 unless given (by path) */
const calc =
  (values: Record<string, number> = {}): RotationCalculation =>
  (_k, path) => {
    const key = path.join('.')
    if (key in values) return values[key]
    if (key === 'total.hp') return 20000
    return path[0] === 'total' ? 0 : 3000
  }

/** A member's tracked HP changes of a kind, with their frames */
const changes = (
  sim: SimulationResult,
  member: CharacterKey,
  kind: 'drain' | 'heal'
) =>
  sim.hits
    .filter(
      (h) =>
        h.characterKey === member &&
        h.path.join('.') === `_marker.hpChange.${kind}`
    )
    .map((h) => ({ t: h.t, ...(h.hpChange as HpChange) }))

/** A conditional's windows: [start, end, value] */
const windows = (sim: SimulationResult, path: string) =>
  sim.buffWindows
    .filter((w) => w.path.join('.') === path)
    .map((w) => [w.start, w.end, w.value])

/** Where a conditional is on: [start, end] */
const on = (sim: SimulationResult, path: string) =>
  sim.buffWindows
    .filter((w) => w.path.join('.') === path && w.value && w.end > w.start)
    .map((w) => [w.start, w.end])

const END = Number.MAX_SAFE_INTEGER

/** A member who heals or drains `target` at given frames (and does nothing else) */
const probe = (
  characterKey: CharacterKey,
  events: { t: number; target: CharacterKey; heal?: number; drain?: number }[]
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  onStart(c) {
    for (const e of events)
      c.at(e.t, (at) => {
        if (e.heal) at.healAmount(characterKey, e.target, e.heal)
        if (e.drain) at.drainHp(e.target, e.drain)
      })
  },
  act: () => ({ frames: 30 }),
})

describe('Hu Tao', () => {
  it('sets A4 and C6 from her starting HP: at 25% or less C6 is on for 10 s from the start', () => {
    const low = play('HuTao W1', ['HuTao'], {
      cons: 6,
      calculate: calc(),
      startHp: { HuTao: 0.2 },
    })
    expect(windows(low, 'HuTao.SanguineRouge')).toEqual([[0, END, 'on']])
    expect(on(low, 'HuTao.ButterflysEmbrace')).toEqual([[0, 600]])
    // (at full HP both are off, whatever the team's conditionals say)
    const full = play('HuTao W1', ['HuTao'], { cons: 6, calculate: calc() })
    expect(windows(full, 'HuTao.SanguineRouge')).toEqual([[0, END, '']])
    expect(windows(full, 'HuTao.ButterflysEmbrace')).toEqual([[0, END, '']])
  })

  it('C6 comes as her HP drops to 25% or less, not from a drain that finds her below it', () => {
    const crossing = play('HuTao E W1', ['HuTao'], {
      cons: 6,
      calculate: calc(),
      startHp: { HuTao: 0.3 },
    })
    const [drain] = changes(crossing, 'HuTao', 'drain')
    expect(drain.after).toBeCloseTo(0.21)
    expect(on(crossing, 'HuTao.ButterflysEmbrace')).toEqual([
      [drain.t, drain.t + 600],
    ])
    // (from 20%: C6 at the start; 61 s later her Skill takes her to 14%, no drop through 25%)
    const below = play('HuTao W61 E W1', ['HuTao'], {
      cons: 6,
      calculate: calc(),
      startHp: { HuTao: 0.2 },
    })
    expect(changes(below, 'HuTao', 'drain')[0].after).toBeCloseTo(0.14)
    expect(on(below, 'HuTao.ButterflysEmbrace')).toEqual([[0, 600]])
  })

  it('her Skill costs 30% of her current HP (game text)', () => {
    const sim = play('HuTao E W1', ['HuTao'], {
      calculate: calc(),
      startHp: { HuTao: 0.5 },
    })
    expect(changes(sim, 'HuTao', 'drain').map((d) => d.after)).toEqual([
      expect.closeTo(0.35),
    ])
  })
})

describe('Xiao', () => {
  it('Bane of All Evil drains 3% / 2.5% / 2% of his current HP each second by Burst level (kqmsim xiao/burst.go)', () => {
    for (const [index, share] of [
      [0, 0.03],
      [3, 0.025],
      [9, 0.02],
    ]) {
      const sim = play('Xiao Q W16', ['Xiao'], {
        calculate: calc({ 'total.burstIndex': index }),
      })
      const drains = changes(sim, 'Xiao', 'drain')
      expect(drains.map((d) => d.t)).toEqual(
        Array.from({ length: 14 }, (_, k) => 117 + 60 * k)
      )
      drains.forEach((d, k) =>
        expect(d.after).toBeCloseTo((1 - share) ** (k + 1), 9)
      )
      expect(sim.hits.some((h) => h.path.join('.') === '_marker.hpLoss')).toBe(
        false
      )
    }
  })
})

describe('Lynette', () => {
  it('Enigma Thrust’s hit heals her 25% of her Max HP, then she loses 6% of her current HP each second, 3 times (kqmsim lynette/skill.go)', () => {
    const sim = play('Lynette E W5', ['Lynette'], {
      calculate: calc({ 'display.skill.hpRegen': 5000 }),
      startHp: { Lynette: 0.5 },
    })
    const thrust = sim.hits.find((h) => h.label === 'Enigma Thrust')!
    const [heal] = changes(sim, 'Lynette', 'heal')
    expect(heal).toMatchObject({ t: thrust.t, amount: 5000 })
    expect(heal.after).toBeCloseTo(0.75)
    const drains = changes(sim, 'Lynette', 'drain')
    // (on her clock: the thrust and its Surging Blade pause her 4 frames each)
    expect(drains.map((d) => d.t - thrust.t)).toEqual([68, 128, 188])
    expect(drains.map((d) => d.after)).toEqual([
      expect.closeTo(0.75 * 0.94),
      expect.closeTo(0.75 * 0.94 ** 2),
      expect.closeTo(0.75 * 0.94 ** 3),
    ])
  })

  it('her heal is a heal event without HP tracking too (no drain then)', () => {
    const sim = play('Lynette E W5', ['Lynette'])
    expect(
      sim.hits.filter((h) => h.path.join('.') === '_heal.skill.hpRegen')
    ).toHaveLength(1)
    expect(changes(sim, 'Lynette', 'drain')).toEqual([])
  })
})

describe('Kuki Shinobu', () => {
  it('sets A1 and C6 from her starting HP: at 25% or less C6 is on for 15 s from the start', () => {
    const sim = play('KukiShinobu W1', ['KukiShinobu'], {
      cons: 6,
      calculate: calc(),
      startHp: { KukiShinobu: 0.2 },
    })
    expect(windows(sim, 'KukiShinobu.underHP')).toEqual([[0, END, 'on']])
    expect(on(sim, 'KukiShinobu.c6Trigger')).toEqual([[0, 900]])
  })

  it('C6 comes as her own HP drops to 25% or less, not from a teammate’s drain', () => {
    const own = play('KukiShinobu E W1', ['KukiShinobu'], {
      cons: 6,
      calculate: calc(),
      startHp: { KukiShinobu: 0.3 },
    })
    const [drain] = changes(own, 'KukiShinobu', 'drain')
    expect(drain.after).toBeCloseTo(0.21)
    expect(on(own, 'KukiShinobu.c6Trigger')).toEqual([[drain.t, drain.t + 900]])
    // (from 20%: C6 at the start only; Hu Tao's drain 61 s later is not hers)
    const team: CharacterKey[] = ['HuTao', 'KukiShinobu']
    const other = play('HuTao W61 E W1', team, {
      cons: { KukiShinobu: 6 },
      calculate: calc(),
      startHp: { KukiShinobu: 0.2 },
    })
    expect(changes(other, 'HuTao', 'drain')).toHaveLength(1)
    expect(on(other, 'KukiShinobu.c6Trigger')).toEqual([[0, 900]])
  })

  it('Sanctifying Ring costs 30% of her current HP, never below 20% (game text)', () => {
    const sim = play('KukiShinobu E W1', ['KukiShinobu'], {
      calculate: calc(),
      startHp: { KukiShinobu: 0.25 },
    })
    expect(changes(sim, 'KukiShinobu', 'drain')[0].after).toBeCloseTo(0.2)
  })

  it('the ring heals the active member without HP tracking too', () => {
    const sim = play('KukiShinobu E W5', ['KukiShinobu'])
    expect(
      sim.hits
        .filter((h) => h.path.join('.') === '_heal.skill.ringHeal')
        .map((h) => h.t)
    ).toEqual([113, 203, 293])
  })
})

describe('Neuvillette', () => {
  it('has no HP of his own without HP tracking: no HP change, A4 left to the team’s conditional', () => {
    const sim = play('Neuvillette E CA W1', ['Neuvillette'])
    expect(sim.hits.some((h) => h.path[1] === 'hpChange')).toBe(false)
    expect(windows(sim, 'Neuvillette.a4Hp')).toEqual([])
  })

  it('C4: any heal he receives on the field makes a Sourcewater Droplet, at full HP too', () => {
    const team: CharacterKey[] = ['Neuvillette', 'Bennett']
    const sim = play('Neuvillette W1 CA W5', team, {
      cons: { Neuvillette: 4 },
      calculate: calc(),
      kits: {
        ...kitModels,
        Bennett: probe('Bennett', [
          { t: 5, target: 'Neuvillette', heal: 1000 },
        ]),
      },
    })
    const healed = sim.hits.find(
      (h) =>
        h.characterKey === 'Neuvillette' &&
        h.path.join('.') === '_marker.healed'
    )
    expect(healed?.t).toBe(5)
    expect(healed?.hpChange).toMatchObject({ amount: 0, overheal: 1000 })
    // (the Charged Attack absorbs that droplet: its heal)
    expect(
      sim.hits.filter(
        (h) =>
          h.characterKey === 'Neuvillette' &&
          h.path.join('.') === '_heal._percent'
      )
    ).toHaveLength(1)
  })

  it('A4 follows his tracked HP from the start (+0.6% Hydro per % above 30%)', () => {
    const sim = play('Neuvillette W1', ['Neuvillette'], {
      calculate: calc(),
      startHp: { Neuvillette: 0.6 },
    })
    expect(windows(sim, 'Neuvillette.a4Hp')).toEqual([[0, END, '30']])
  })
})

describe('Lyney', () => {
  it('without HP tracking his HP is full: each Prop Arrow drains and adds a stack', () => {
    const sim = play('Lyney 3[CA] E W1', ['Lyney'])
    expect(sim.hits.some((h) => h.path[1] === 'hpChange')).toBe(false)
    expect(
      sim.hits.some((h) => h.label === 'Bewildering Lights (3 Prop Surplus)')
    ).toBe(true)
  })

  it('on tracked HP his Prop Arrows drain 20% down to 60%, and Bewildering Lights heals 20% per stack', () => {
    const sim = play('Lyney 3[CA] E W1', ['Lyney'], { calculate: calc() })
    expect(changes(sim, 'Lyney', 'drain').map((d) => d.after)).toEqual([
      expect.closeTo(0.8),
      expect.closeTo(0.6),
    ])
    expect(
      sim.hits.some((h) => h.label === 'Bewildering Lights (2 Prop Surplus)')
    ).toBe(true)
    expect(changes(sim, 'Lyney', 'heal').map((h) => h.after)).toEqual([1])
  })
})

describe('Wriothesley', () => {
  it('marks Chilling Penalty’s HP changes only through tracked HP', () => {
    const text = 'Wriothesley E N3 W1'
    const untracked = play(text, ['Wriothesley'])
    expect(untracked.hits.some((h) => h.path[1] === 'hpChange')).toBe(false)
    const tracked = play(text, ['Wriothesley'], { calculate: calc() })
    const punches = tracked.hits.filter((h) =>
      h.label?.startsWith('Repelling Fist')
    )
    expect(changes(tracked, 'Wriothesley', 'drain')).toHaveLength(
      punches.length
    )
  })

  it('turns a Charged Attack into a Rebuke below 60% HP: every 5 s, every 2.5 s at C1', () => {
    const attacks = (cons: number, hp: number) =>
      play(
        'Wriothesley CA W1 CA W1.5 CA W3 CA W1',
        ['Wriothesley', 'Bennett'],
        {
          cons: { Wriothesley: cons },
          calculate: calc(),
          startHp: { Wriothesley: hp },
          kits: {
            ...kitModels,
            // (each Rebuke heals 30%: taken off again)
            Bennett: probe(
              'Bennett',
              [30, 300].map((t) => ({ t, target: 'Wriothesley', drain: 6000 }))
            ),
          },
        }
      )
        .hits.filter((h) => h.path[0] === 'charged')
        .map((h) => (h.path[1] === 'rebukeDmg' ? 'Rebuke' : 'plain'))
    expect(attacks(0, 0.5)).toEqual(['Rebuke', 'plain', 'plain', 'Rebuke'])
    expect(attacks(1, 0.5)).toEqual(['Rebuke', 'plain', 'Rebuke', 'Rebuke'])
    expect(attacks(1, 1)[0]).toBe('plain')
  })
})

describe('Furina', () => {
  // (a Burst of 300 frames that a Normal Attack can cancel after 40)
  const long: KitModel = {
    ...probe('Bennett', []),
    act: (_c, _s, { kind }) =>
      kind === 'burst'
        ? { frames: 300, framesInto: { normal: 40 } }
        : { frames: 20 },
  }
  const drained = (then: string) => {
    const sim = play(
      `Furina E -> Bennett W2 Q ${then}`,
      ['Furina', 'Bennett'],
      {
        kits: { ...kitModels, Bennett: long },
        calculate: calc(),
      }
    )
    const start = sim.actions.find((a) => a.text === 'Q')!.start
    const during = (member: CharacterKey, from: number, to: number) =>
      changes(sim, member, 'drain').filter(
        ({ t }) => t >= start + from && t <= start + to
      ).length
    return { during, party: during('Furina', 41, 300) }
  }

  it('her Salon spares the active member for the whole Burst, a wait after its cancel included', () => {
    const { during, party } = drained('W6')
    expect(party).toBeGreaterThan(2)
    expect(during('Bennett', 0, 300)).toBe(0)
    expect(during('Bennett', 301, 400)).toBeGreaterThan(0)
  })

  it('but not once another action has cancelled it', () => {
    const { during, party } = drained('N1 W6')
    expect(during('Bennett', 0, 40)).toBe(0)
    expect(during('Bennett', 41, 300)).toBe(party)
  })
})
