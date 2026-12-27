/** A sheet or a share picture shows the first rotation beside the rotation, when it is its own. */
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { shownRotation } from './shownRotation'

const t = ((_key: string, text: string) => text) as unknown as TFunction
const names: RotationMember[] = [
  { characterKey: 'Mavuika', name: 'Mavuika' },
  { characterKey: 'Bennett', name: 'Bennett' },
  { characterKey: 'TravelerCryo', name: 'Traveler (Cryo)' },
]
const Text = 'Bennett E Q -> TravelerCryo E Q -> Mavuika E 3[N3D]'
const turns = ['Bennett E Q', 'Traveler (Cryo) E Q', 'Mavuika E 3[N3D]']

describe('shownRotation', () => {
  it('has the rotation alone without a first rotation of its own', () => {
    expect(shownRotation({ Text }, names, t)).toEqual({ turns })
    expect(shownRotation({ Text, Opener: '  ' }, names, t)).toEqual({ turns })
    expect(shownRotation({ Text, Opener: Text }, names, t)).toEqual({ turns })
  })

  it('has the first rotation as it was typed, members by name', () => {
    const Opener =
      'Bennett E Q -> TravelerCryo Q -> Mavuika Q 6[C2D] -> Bennett E -> Mavuika E 3[N3D]'
    expect(shownRotation({ Text, Opener }, names, t)).toEqual({
      turns,
      opener: {
        label: 'First rotation',
        turns: [
          'Bennett E Q',
          'Traveler (Cryo) Q',
          'Mavuika Q 6[C2D]',
          'Bennett E',
          'Mavuika E 3[N3D]',
        ],
      },
    })
  })

  it('calls a Skill or two before the rotation its setup, without the rotation again', () => {
    const { opener } = shownRotation(
      { Text, Opener: `Mavuika E -> ${Text}` },
      names,
      t
    )
    expect(opener).toEqual({ label: 'Setup', turns: ['Mavuika E'] })
  })

  it('has nothing for a team that plays the attacks entered, or no rotation', () => {
    const Opener = 'Mavuika E -> Bennett E Q'
    expect(shownRotation({ Text, Opener, UseAttacks: '1' }, names, t)).toEqual({
      turns: [],
    })
    expect(shownRotation({ Opener }, names, t)).toEqual({ turns: [] })
    expect(shownRotation(undefined, names, t)).toEqual({ turns: [] })
  })
})
