import { describe, expect, it } from 'vitest'
import { rotationAttacks, sampledAttacks } from '../rotationAttacks'
import type { SimHit, SimulationResult } from '../simulationTypes'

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

describe('sampledAttacks', () => {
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
