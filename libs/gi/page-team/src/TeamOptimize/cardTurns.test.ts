/** A share picture shows whose turn each one is by its face: the turns are read as the parser does. */
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { cardRotations, cardTurns } from './cardTurns'

const members: RotationMember[] = [
  { characterKey: 'Mavuika', name: 'Mavuika' },
  { characterKey: 'Bennett', name: 'Bennett' },
  { characterKey: 'TravelerCryo', name: 'Traveler (Cryo)' },
  { characterKey: 'KaedeharaKazuha', name: 'Kaedehara Kazuha' },
]

describe('cardTurns', () => {
  it('has whose turn it is and what it does, as typed', () => {
    expect(cardTurns(['Bennett EQ', 'Mavuika E 3[N3D]'], members)).toEqual([
      { text: 'Bennett EQ', member: 1, actions: 'EQ' },
      { text: 'Mavuika E 3[N3D]', member: 0, actions: 'E 3[N3D]' },
    ])
  })

  it('knows a member by a short name and by one of several words', () => {
    expect(
      cardTurns(['Kazuha tE P Q', 'Traveler (Cryo) E Q', 'Ben E'], members)
    ).toEqual([
      { text: 'Kazuha tE P Q', member: 3, actions: 'tE P Q' },
      { text: 'Traveler (Cryo) E Q', member: 2, actions: 'E Q' },
      { text: 'Ben E', member: 1, actions: 'E' },
    ])
  })

  it('takes several turns typed as one apart', () => {
    expect(cardTurns(['Bennett E Q, Kazuha E  Mavuika Q'], members)).toEqual([
      { text: 'Bennett E Q', member: 1, actions: 'E Q' },
      { text: 'Kazuha E', member: 3, actions: 'E' },
      { text: 'Mavuika Q', member: 0, actions: 'Q' },
    ])
  })

  it('keeps a turn that names no member as it was typed', () => {
    expect(cardTurns(['wait for the shield'], members)).toEqual([
      { text: 'wait for the shield' },
    ])
  })

  it('has a member alone for the way back to the start', () => {
    expect(cardTurns(['Mavuika'], members)).toEqual([
      { text: 'Mavuika', member: 0, actions: '' },
    ])
  })
})

describe('cardRotations', () => {
  const turns = ['Bennett E Q', 'Mavuika Q']

  it('has the first rotation before the one that goes round', () => {
    const opener = { label: 'Setup', turns: ['Mavuika E'] }
    expect(
      cardRotations({ turns, opener }, members, 'Rotation').map((r) => [
        r.label,
        r.turns.length,
      ])
    ).toEqual([
      ['Setup', 1],
      ['Rotation', 2],
    ])
  })

  it('has none for a team without a written rotation', () => {
    expect(cardRotations({ turns: [] }, members, 'Rotation')).toEqual([])
    expect(cardRotations({ turns }, members, 'Rotation')).toHaveLength(1)
  })
})
