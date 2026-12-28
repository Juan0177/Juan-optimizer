import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { meetsSetRules, setRuleOf } from '../setRules'

const SETS = ['A', 'B', 'C', 'D'] as const
const RULES = [undefined, [2], [4], [2, 4]] as const

/** Every build of these sets, as their places in `SETS` (-1: no piece) */
function* builds(from = -1): Generator<number[]> {
  const count = SETS.length - from
  for (let i = 0; i < count ** 5; i++)
    yield [0, 1, 2, 3, 4].map(
      (s) => from + (Math.floor(i / count ** s) % count)
    )
}

describe('the set rules of a search that asks often', () => {
  it('says the same as the rules read piece by piece, for every build and rule', () => {
    for (const a of RULES)
      for (const rainbow of RULES)
        for (const twoTwo of [undefined, [2]]) {
          const exclusion = {
            ...(a && { A: a }),
            B: [4],
            ...(rainbow && { rainbow }),
            ...(twoTwo && { twoTwo }),
          } as unknown as ArtSetExclusion
          const keeps = setRuleOf(SETS, exclusion)!
          for (const sets of builds()) {
            const arts = sets
              .filter((set) => set >= 0)
              .map((set) => ({ setKey: SETS[set] }))
            if (keeps(sets) !== meetsSetRules(arts as never, exclusion))
              expect({ sets, exclusion, keeps: keeps(sets) }).toBe('the other')
          }
        }
  })

  it('no rule at all: nothing to ask', () => {
    expect(setRuleOf(SETS, undefined)).toBeUndefined()
    expect(setRuleOf(SETS, {})).toBeUndefined()
    expect(setRuleOf(SETS, { rainbow: [] } as never)).toBeUndefined()
  })
})
