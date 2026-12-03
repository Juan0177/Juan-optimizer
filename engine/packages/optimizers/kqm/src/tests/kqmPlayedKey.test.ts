import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type { TeamOptOpeningEnergy } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { playedKey } from '../kqmRunProblems'

const opening = (cost: number): TeamOptOpeningEnergy => ({
  characterKey: 'Shenhe',
  castTime: 2,
  seconds: 10,
  cost,
  electroInterval: 0,
  members: {},
})
const play = (energy: KqmPlayed['energy']): KqmPlayed => ({
  attacks: {
    Shenhe: [{ path: ['skill', 'press'], hits: 1, hitMode: 'avgHit' }],
  },
  rotationTime: 20,
  energyRotationTime: 20,
  energy,
})

describe('a play’s key (the work its problems are kept under)', () => {
  it('tells apart plays of the same attacks whose energy the calculator reads differently', () => {
    const a = play({ members: {}, opening: [opening(60)] })
    const b = play({ members: {}, opening: [opening(80)] })
    expect(playedKey(a, false)).not.toBe(playedKey(b, false))
    expect(playedKey(a, true)).not.toBe(playedKey(b, true))
  })

  it('a refit reads all of the energy, a run its opening and timeline', () => {
    const a = play({ members: {}, nightsoulBursts: 1 })
    const b = play({ members: {}, nightsoulBursts: 2 })
    expect(playedKey(a, false)).toBe(playedKey(b, false))
    expect(playedKey(a, true)).not.toBe(playedKey(b, true))
  })
})
