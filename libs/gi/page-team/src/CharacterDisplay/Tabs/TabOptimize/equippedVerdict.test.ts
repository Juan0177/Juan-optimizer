import type { ArtifactsBySlot } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { equippedVerdict } from './equippedVerdict'

const piece = (id: string, set = 'GladiatorsFinale') => ({
  id,
  setKey: set as never,
})
const equipped = [
  piece('f'),
  piece('p'),
  piece('s'),
  piece('g'),
  piece('c', 'WanderersTroupe'),
]
const pool = (ids: string[]): ArtifactsBySlot => ({
  base: {},
  values: {
    flower: ids.includes('f') ? [{ id: 'f', values: {} }] : [],
    plume: ids.includes('p') ? [{ id: 'p', values: {} }] : [],
    sands: ids.includes('s') ? [{ id: 's', values: {} }] : [],
    goblet: ids.includes('g') ? [{ id: 'g', values: {} }] : [],
    circlet: ids.includes('c') ? [{ id: 'c', values: {} }] : [],
  },
})
const er = (value: number) => ({
  key: '0',
  name: 'Energy Recharge',
  minimum: '150%',
  value,
  min: 1.5,
})
const verdict = (over: Partial<Parameters<typeof equippedVerdict>[0]>) =>
  equippedVerdict({
    equipped,
    value: 1000,
    best: 900,
    constraints: [],
    pool: pool(['f', 'p', 's', 'g', 'c']),
    exclusion: {},
    ...over,
  })

describe('the equipped build beside a run’s best', () => {
  it('says nothing when a build found beats it', () => {
    expect(verdict({ best: 1001 })).toBeUndefined()
  })

  it('is the best there is when it scores as much and the run could pick it', () => {
    expect(verdict({ best: 1000 })).toEqual({
      value: 1000,
      best: 1000,
      unmet: [],
      outside: 0,
      sets: false,
    })
    // (the GPU's single-precision score, a hair above it)
    expect(verdict({ best: 1000.0001 })).toBeDefined()
  })

  it('names what keeps it out: a minimum it misses, pieces the run may not use, the set rules', () => {
    expect(
      verdict({
        constraints: [er(1.2)],
        pool: pool(['f', 'p', 's']),
        exclusion: { GladiatorsFinale: [4] },
      })
    ).toMatchObject({
      unmet: [{ key: '0', name: 'Energy Recharge', minimum: '150%' }],
      outside: 2,
      sets: true,
    })
    expect(verdict({ constraints: [er(1.6)] })).toMatchObject({ unmet: [] })
  })
})
