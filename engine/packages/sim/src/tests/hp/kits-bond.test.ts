/**
 * Bond of Life kits on the core's Bond (`sim/src/health.ts`): Arlecchino, Clorinde and Sigewinne,
 * and Furina's Fanfare and Endless Waltz around heals a kit blocks, against the game text and
 * kqmsim.
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import type { SimulationResult } from '../../simulationTypes'
import type {
  BondChange,
  HpChange,
  KitModel,
  RotationCalculation,
} from '../../types'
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

/** Every heal a member received (`_marker.healed`), with its frame */
const healed = (sim: SimulationResult, member: CharacterKey) =>
  sim.hits
    .filter(
      (h) => h.characterKey === member && h.path.join('.') === '_marker.healed'
    )
    .map((h) => ({ t: h.t, ...(h.hpChange as HpChange) }))

/** A member's Bond of Life markers: frame, kind ('gain', 'loss', 'clear') and the change */
const bonds = (sim: SimulationResult, member: CharacterKey) =>
  sim.hits
    .filter(
      (h) =>
        h.characterKey === member &&
        h.path[0] === '_marker' &&
        h.path[1] === 'bondOfLife'
    )
    .map((h) => ({ ...(h.bondChange as BondChange), t: h.t, kind: h.path[2] }))

/** A member who heals `target` by an amount at given frames (and does nothing else) */
const healer = (
  characterKey: CharacterKey,
  target: CharacterKey,
  heals: { t: number; amount: number }[],
  bond?: { t: number; fraction: number }
): KitModel => ({
  characterKey,
  element: 'pyro',
  source: 'test',
  onStart(c) {
    for (const h of heals)
      c.at(h.t, (at) => at.healAmount(characterKey, target, h.amount))
    if (bond) c.at(bond.t, (at) => at.addBond(target, bond.fraction))
  },
  act: () => ({ frames: 30 }),
})

describe('Arlecchino', () => {
  it('Balemoon Rising heals 1.5× her Bond of Life + 1.5× ATK, the Bond paid off first (kqmsim arlecchino/burst.go)', () => {
    const sim = play('Arlecchino E W6 CA Q W3', ['Arlecchino'], {
      calculate: calc({ 'total.atk': 2000 }),
      startHp: { Arlecchino: 0.1 },
    })
    // (the upgraded directive: 130% Bond; the heal 1.5 × 26000 + 1.5 × 2000)
    const q = sim.actions.find((a) => a.text === 'Q')!.start
    const [heal] = healed(sim, 'Arlecchino')
    expect(heal.t).toBe(q + 123)
    expect(heal.bondAbsorbed).toBeCloseTo(26000)
    expect(heal.amount).toBeCloseTo(16000)
    expect(heal.after).toBeCloseTo(0.9)
    expect(
      bonds(sim, 'Arlecchino').map((b) => [b.t - q, b.kind, b.after])
    ).toEqual([
      [expect.any(Number), 'gain', expect.closeTo(1.3)],
      [123, 'clear', 0],
    ])
  })

  it('only her own Burst heals her: Bennett’s field restores none of her HP, and gives her no ATK below 70%', () => {
    const team: CharacterKey[] = ['Bennett', 'Arlecchino']
    const sim = play('Bennett Q -> Arlecchino W5', team, {
      calculate: calc(),
      startHp: { Arlecchino: 0.5 },
    })
    const heals = healed(sim, 'Arlecchino')
    expect(heals.length).toBeGreaterThan(2)
    for (const h of heals)
      expect(h).toMatchObject({ amount: 0, overheal: 0, blocked: 3000 })
    expect(
      sim.buffWindows.some(
        (w) =>
          w.path.join('.') === 'Bennett.fieldRecipient' &&
          w.recipient === 'Arlecchino'
      )
    ).toBe(false)
  })

  it('without HP tracking her Bond of Life still plays (Masque) and Balemoon Rising clears it', () => {
    const sim = play('Arlecchino E W6 CA N1 Q W3', ['Arlecchino'])
    expect(sim.hits.find((h) => h.label === 'N1')?.element).toBe('pyro')
    const q = sim.actions.find((a) => a.text === 'Q')!.start
    expect(bonds(sim, 'Arlecchino').at(-1)).toMatchObject({
      t: q + 123,
      kind: 'clear',
      after: 0,
    })
  })
})

describe('Clorinde', () => {
  it('Impale the Night heals 104% of her Bond of Life (110% from 100%), the Bond paid off first (kqmsim clorinde/skill.go)', () => {
    for (const [text, bond, mult] of [
      ['Clorinde E N2 E W1', 0.7, 1.04],
      ['Clorinde E N3 E W1', 1.05, 1.1],
    ] as const) {
      const sim = play(text, ['Clorinde'], {
        calculate: calc(),
        startHp: { Clorinde: 0.5 },
      })
      const [heal] = healed(sim, 'Clorinde')
      expect(heal.bondAbsorbed).toBeCloseTo(bond * 20000)
      expect(heal.amount).toBeCloseTo(bond * 20000 * (mult - 1))
      expect(bonds(sim, 'Clorinde').at(-1)).toMatchObject({
        t: heal.t,
        kind: 'clear',
      })
    }
  })

  it('Night Vigil turns other healing into Bond of Life, 100% with A4 (80% without), restoring no HP; after it heals', () => {
    const team: CharacterKey[] = ['Clorinde', 'Bennett']
    for (const [asc, share] of [
      [6, 0.2],
      [1, 0.16],
    ]) {
      const sim = play('Clorinde E W12', team, {
        calculate: calc({ asc }),
        startHp: { Clorinde: 0.5 },
        kits: {
          ...kitModels,
          Bennett: healer('Bennett', 'Clorinde', [
            { t: 30, amount: 4000 },
            { t: 600, amount: 4000 },
          ]),
        },
      })
      const [inVigil, after] = healed(sim, 'Clorinde')
      expect(inVigil).toMatchObject({ t: 30, amount: 0, blocked: 4000 })
      expect(bonds(sim, 'Clorinde')).toEqual([
        expect.objectContaining({
          t: 30,
          kind: 'gain',
          after: expect.closeTo(share),
        }),
        expect.objectContaining({ t: 600, kind: 'clear' }),
      ])
      // (out of Night Vigil the heal pays the Bond, then restores HP)
      expect(after.t).toBe(600)
      expect(after.bondAbsorbed).toBeCloseTo(share * 20000)
      expect(after.amount).toBeCloseTo(4000 - share * 20000)
    }
  })

  it('A4: a Bond of Life change from 100% or more adds a CRIT Rate stack for 15 s', () => {
    const sim = play('Clorinde E N3 E W1', ['Clorinde'], { calculate: calc() })
    const clear = bonds(sim, 'Clorinde').at(-1)!
    expect(clear.before).toBeCloseTo(1.05)
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Clorinde.a4BondChanges')
        .map((w) => [w.start, w.end - w.start])
    ).toEqual([[clear.t, 900]])
  })
})

describe('Sigewinne', () => {
  /** Her Energy markers from a Bond of Life clear */
  const energy = (sim: SimulationResult) =>
    sim.hits
      .filter((h) => h.label === 'Sigewinne Bond of Life cleared')
      .map((h) => [h.t, h.path.join('.')])

  it('her droplets give Bond of Life (10% Max HP each); clearing it restores 1 Energy per 2,000 HP of it (kqmsim skill.go)', () => {
    const sim = play('Sigewinne E Q W10', ['Sigewinne'], {
      calculate: calc({ 'display.skill.selfHeal': 10000 }),
    })
    const q = sim.actions.find((a) => a.text === 'Q')!.start
    expect(bonds(sim, 'Sigewinne').map((b) => [b.t, b.kind, b.after])).toEqual([
      [q + 99, 'gain', expect.closeTo(0.1)],
      [q + 99, 'gain', expect.closeTo(0.2)],
      [463, 'clear', 0],
    ])
    // (the final bubble's self-heal pays the 4,000 HP of Bond)
    expect(energy(sim)).toEqual([[463, '_marker.flatEnergy.2']])
    // (without HP tracking no heal clears it)
    expect(energy(play('Sigewinne E Q W10', ['Sigewinne']))).toEqual([])
  })

  it('restores at most 5 Energy for a clear', () => {
    const team: CharacterKey[] = ['Sigewinne', 'Bennett']
    const sim = play('Sigewinne E Q W10', team, {
      calculate: calc({ 'display.skill.selfHeal': 20000 }),
      kits: {
        ...kitModels,
        Bennett: healer('Bennett', 'Sigewinne', [], { t: 1, fraction: 0.6 }),
      },
    })
    expect(energy(sim)).toEqual([[463, '_marker.flatEnergy.5']])
  })

  it('A4: her heals get +3% per 1,000 HP of the party’s Bond of Life, from the Bond as she heals', () => {
    const team: CharacterKey[] = ['Sigewinne', 'Bennett']
    const sim = play('Sigewinne E Q W10', team, {
      calculate: calc({ 'display.skill.selfHeal': 10000 }),
      kits: { ...kitModels, Bennett: healer('Bennett', 'Bennett', []) },
    })
    // (bounces at 35, 142, 249, 356 and 463; the droplets' Bond from 140)
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Sigewinne.a4TeamBond')
        .map((w) => [w.start, w.value])
    ).toEqual([
      [0, ''],
      [142, '4000'],
    ])
  })
})

describe('Furina around heals a kit blocks', () => {
  const team: CharacterKey[] = ['Furina', 'Arlecchino', 'Bennett']
  const run = (startHp: Partial<Record<CharacterKey, number>>) =>
    play('Furina Q -> Arlecchino W8', team, {
      cons: { Furina: 0 },
      calculate: calc(),
      startHp,
      kits: {
        ...kitModels,
        Bennett: healer('Bennett', 'Arlecchino', [
          { t: 200, amount: 4000 },
          { t: 300, amount: 4000 },
        ]),
      },
    })

  it('no Fanfare from heals Arlecchino blocks (no HP changes)', () => {
    const sim = run({ Arlecchino: 0.5 })
    expect(healed(sim, 'Arlecchino').map((h) => h.blocked)).toEqual([
      4000, 4000,
    ])
    const fanfare = sim.buffWindows
      .filter((w) => w.path.join('.') === 'Furina.burstFanfare' && w.value)
      .map((w) => Number(w.value))
    expect(Math.max(0, ...fanfare)).toBe(0)
  })

  it('no Endless Waltz from them at full HP (no healing received, none overflows)', () => {
    const sim = run({})
    expect(healed(sim, 'Arlecchino').map((h) => h.overheal)).toEqual([0, 0])
    expect(
      sim.hits.filter(
        (h) =>
          h.characterKey === 'Furina' && h.path.join('.') === '_heal._percent'
      )
    ).toEqual([])
  })
})
