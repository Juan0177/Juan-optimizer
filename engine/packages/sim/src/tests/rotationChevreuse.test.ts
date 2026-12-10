import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../parse'
import { rotationAttacks } from '../rotationAttacks'
import { simulateRotation } from '../simulate'

function run(
  text: string,
  members: CharacterKey[],
  cons: Partial<Record<CharacterKey, number>> = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: cons,
    repeats: 1,
    keep: 'all',
  })
}

describe('Chevreuse', () => {
  it('C6: each heal adds a stack with its own 8 s, up to 3 (gcsim cons.go: one mod per heal)', () => {
    const sim = run(
      'Chevreuse E -> Xiangling N3 N3 N3 N3 N3 N3',
      ['Chevreuse', 'Xiangling'],
      { Chevreuse: 6 }
    )
    const stacks = new Set(
      rotationAttacks(sim).Xiangling!.flatMap(
        (a) =>
          a.states
            ?.filter((s) => s.path[1] === 'c6AfterHealStacks')
            .map((s) => s.value) ?? []
      )
    )
    expect([...stacks].sort()).toEqual(['1', '2', '3'])
  })
})
