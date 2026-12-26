import type { SimGear, SimulationResult } from '@genshin-optimizer/engine/sim'
import { rotationTemplates } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { writtenEnergy } from '../../writtenEnergy'
import { simulateWrittenWithPlay } from '../../writtenPlay'
import type { WrittenOptions } from '../../writtenRotation'
import { data, playArgs } from './writtenPlayCompare'

/** One of a kit with more samples than the Energy's own play has, and one with an optional Burst */
const TEMPLATES = [
  'Eula-RaidenShogun-Rosaria-Zhongli',
  'Mavuika-Citlali-Xilonen-Bennett',
  'Mitya-Odette-Valeriy-Sucrose',
]
const templates = rotationTemplates.filter((t) => TEMPLATES.includes(t.id))

/** A fight of so many rotations from no Energy, all of them counted */
const fight = (
  members: CharacterKey[],
  text: string,
  rotations: number,
  gear?: Partial<Record<CharacterKey, SimGear>>
): WrittenOptions => ({
  ...playArgs(members, text, 'kqm', gear),
  timing: { edits: {}, rotations, countOpener: true },
  zeroEnergy: true,
})

/** What the fight's own play gives its Energy, and that Energy with it and with plays of its own */
const energies = (args: WrittenOptions) => {
  const { played, play, opening } = simulateWrittenWithPlay(args)
  const energy = (whole?: SimulationResult, begun?: SimulationResult) =>
    writtenEnergy(
      played!.sim!,
      played!.fromStart!,
      args,
      false,
      true,
      whole,
      begun
    )
  return {
    play,
    opening,
    shared: data(energy(play, opening)),
    apart: data(energy()),
  }
}

const members: CharacterKey[] = ['Bennett', 'Xiangling']

describe('a fight from no Energy played once for its damage and its Energy', () => {
  it.each(
    templates.flatMap((t) =>
      [2, 4].map((rotations) => [t.id, rotations, t] as const)
    )
  )('counts as plays of its own do: %s, %i rotations', (_, rotations, t) => {
    const { shared, apart } = energies(fight(t.members, t.text, rotations))
    expect(shared).toEqual(apart)
  })

  it('needs no other play', () => {
    const text = 'Bennett E Q -> Xiangling Q E N3 W10'
    const { play, opening, shared, apart } = energies(fight(members, text, 4))
    expect(play).toBeDefined()
    expect(opening).toBeDefined()
    expect(shared).toEqual(apart)
  })

  it('plays its beginning again where a Burst is optional: that leaves out all of them', () => {
    const text = 'Bennett E Q? -> Xiangling Q E N3 W10'
    const { play, opening, shared, apart } = energies(fight(members, text, 4))
    expect(play).toBeDefined()
    expect(opening).toBeUndefined()
    expect(shared).toEqual(apart)
  })

  it.each<[string, WrittenOptions]>([
    ['of one rotation', fight(members, 'Bennett E Q -> Xiangling Q E N3', 1)],
    [
      'with a weapon that may reset a Skill',
      fight(members, 'Bennett E Q -> Xiangling Q E N3', 4, {
        Bennett: { weapon: 'SacrificialSword', refinement: 5 },
      }),
    ],
  ])('has its Energy of plays of their own: %s', (_, args) => {
    expect(simulateWrittenWithPlay(args).play).toBeUndefined()
  })
})
