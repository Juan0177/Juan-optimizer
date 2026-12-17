import type {
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { setRulesReachable } from '../setRules'

/** A piece of each set in each of its slots (all five unless given) */
const pieces = (sets: Record<string, readonly ArtifactSlotKey[] | 'all'>) =>
  Object.entries(sets).flatMap(([setKey, slots]) =>
    (slots === 'all' ? allArtifactSlotKeys : slots).map((slotKey) => ({
      setKey: setKey as ArtifactSetKey,
      slotKey,
    }))
  )
const only4 = (setKey: string, others: string[]): ArtSetExclusion =>
  ({
    rainbow: [2, 4],
    [setKey]: [2],
    ...Object.fromEntries(others.map((k) => [k, [2, 4]])),
  }) as ArtSetExclusion

describe('whether any build of the pieces keeps to the set rules', () => {
  it('no rules, or a 4-piece set allowed alone with four of its slots: kept', () => {
    expect(setRulesReachable(pieces({ A: 'all' }), undefined)).toBe(true)
    expect(setRulesReachable(pieces({ A: 'all' }), {})).toBe(true)
    expect(
      setRulesReachable(
        pieces({
          Instructor: ['flower', 'plume', 'goblet', 'circlet'],
          B: 'all',
        }),
        only4('Instructor', ['B'])
      )
    ).toBe(true)
  })

  it('a 4-piece set allowed alone with no pieces, or pieces in three slots only: not kept', () => {
    const others = ['B', 'C', 'D']
    expect(
      setRulesReachable(
        pieces({ B: 'all', C: 'all', D: 'all' }),
        only4('Instructor', others)
      )
    ).toBe(false)
    expect(
      setRulesReachable(
        pieces({ Instructor: ['flower', 'plume', 'goblet'], B: 'all' }),
        only4('Instructor', ['B'])
      )
    ).toBe(false)
  })

  it('2 + 2 + 1 or 3 + 2 when two sets allow their 2 pieces and singles are allowed', () => {
    const exclusion = { A: [4], B: [4] } as ArtSetExclusion
    expect(
      setRulesReachable(
        pieces({ A: ['flower', 'plume'], B: ['sands', 'goblet'], C: 'all' }),
        exclusion
      )
    ).toBe(true)
    // (no single allowed, no 4-piece: 3 + 2 of the two sets)
    expect(
      setRulesReachable(
        pieces({ A: ['flower', 'plume', 'sands'], B: ['goblet', 'circlet'] }),
        { ...exclusion, rainbow: [2, 4] } as ArtSetExclusion
      )
    ).toBe(true)
    expect(
      setRulesReachable(pieces({ A: ['flower', 'plume'], B: 'all' }), {
        A: [2, 4],
        B: [2, 4],
        rainbow: [2, 4],
      } as ArtSetExclusion)
    ).toBe(false)
  })

  it('undecided past its budget: counted as kept, never blocking a run', () => {
    const many = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`S${i}`, 'all' as const])
    )
    const none = {
      ...Object.fromEntries(Object.keys(many).map((k) => [k, [2, 4]])),
      rainbow: [2, 4],
    } as ArtSetExclusion
    // (no set's 2 or 4 pieces and at most one single: no build, found within the default budget)
    expect(setRulesReachable(pieces(many), none)).toBe(false)
    expect(setRulesReachable(pieces(many), none, 10)).toBe(true)
  })
})
