import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { neverPlayed, neverWhole, withoutActions } from '../rotationLeftOut'

const members = (['Bennett', 'HuTao'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
/** The places of the last so many actions of the visit at `step` */
const lastOf = (text: string, step: number, count: number) => {
  const { steps } = parseRotation(text, members)
  const end = steps.slice(0, step + 1).reduce((n, s) => n + s.actions.length, 0)
  return Array.from({ length: count }, (_, i) => end - count + i)
}

describe('what is never played', () => {
  const sim = (
    leftOut: number[][],
    played: number[],
    waited: number[] = []
  ) => {
    const at = (all: number[]) => all.map((index) => ({ text: 'N1', index }))
    return {
      leftOut: leftOut.map((all, rotation) => ({
        actions: at(all),
        rotation,
      })),
      actions: at(played),
      waits: at(waited),
    } as unknown as SimulationResult
  }
  it('is left out in each rotation, not once and played another time', () => {
    expect(neverPlayed(sim([[4, 5], [5]], [0, 1, 2, 3, 4]))).toEqual([5])
    expect(neverPlayed(sim([[4, 5]], [0, 1, 2, 3], [4]))).toEqual([5])
  })
  it('is none where all is played, or only the first rotation leaves some out', () => {
    expect(neverPlayed(sim([], [0, 1]))).toEqual([])
    const opening = {
      ...sim([], [0, 1]),
      leftOut: [{ actions: [{ text: 'N1', openerIndex: 3 }] }],
    } as unknown as SimulationResult
    expect(neverPlayed(opening)).toEqual([])
  })
})

describe('a string that is never played whole', () => {
  const sim = (cuts: number[], played: string[]) =>
    ({
      leftOut: cuts.map((hits) => ({
        actions: [
          { text: `N5→N${hits}`, index: 2, hits },
          { text: 'D', index: 3 },
        ],
      })),
      actions: [
        { text: 'E', index: 1 },
        ...played.map((text) => ({ text, index: 2 })),
      ],
    }) as unknown as SimulationResult
  it('is as long as it gets at most', () => {
    expect(neverWhole(sim([1, 3], ['N1', 'N3']))).toEqual({ 2: 'N3' })
  })
  it('is none that is played whole once, or not at all', () => {
    expect(neverWhole(sim([1], ['N1', 'N5']))).toEqual({})
    expect(neverWhole(sim([], ['N5', 'N5']))).toEqual({})
    expect(neverPlayed(sim([1, 3], ['N1', 'N3']))).toEqual([3])
  })
})

describe('a rotation without some of its actions', () => {
  it.each<[string, number, number, string]>([
    [
      'Bennett E Q -> HuTao E 9[N2 CA J] -> Bennett',
      1,
      6,
      'Bennett E Q -> HuTao E 7[N2 CA J] -> Bennett',
    ],
    [
      'Bennett E Q -> HuTao E 8[N2 CA J] N2 CA J -> Bennett',
      1,
      4,
      'Bennett E Q -> HuTao E 7[N2 CA J] N2 CA -> Bennett',
    ],
    // (a word an action: the other visits stay as they are written)
    [
      'HuTao E 2N2CD N1 -> Bennett EQ -> HuTao',
      0,
      1,
      'HuTao E 2[N2 C D] -> Bennett E Q -> HuTao',
    ],
    // (an optional action's alternative is no action of its own)
    [
      'Bennett E -> HuTao E N2 CA Q?/N3 CA N2 -> Bennett',
      1,
      2,
      'Bennett E -> HuTao E N2 CA Q?/N3 -> Bennett',
    ],
  ])('%s', (text, step, count, expected) => {
    expect(withoutActions(text, lastOf(text, step, count), members)).toBe(
      expected
    )
  })

  it('has a string that is never whole as long as it gets', () => {
    const text = 'Bennett E Q -> HuTao E 3[N4 D] N3 -> Bennett'
    expect(withoutActions(text, [8], members, { 7: 'N2' })).toBe(
      'Bennett E Q -> HuTao E 2[N4 D] N2 N3 -> Bennett'
    )
    expect(withoutActions(text, [], members, { 9: 'N1' })).toBe(
      'Bennett E Q -> HuTao E 3[N4 D] N1 -> Bennett'
    )
  })

  it('keeps a word with an action that is played, and a visit with nothing else', () => {
    const group = 'Bennett E -> HuTao E [Q N2 CA]? -> Bennett'
    expect(withoutActions(group, lastOf(group, 1, 2), members)).toBeUndefined()
    const all = 'Bennett E -> HuTao N2 CA -> Bennett'
    expect(withoutActions(all, lastOf(all, 1, 2), members)).toBeUndefined()
  })

  it('is none where nothing is left out', () => {
    expect(withoutActions('HuTao E N2 CA', [], members)).toBeUndefined()
  })
})
