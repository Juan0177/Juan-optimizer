/**
 * `seenHits`: the hits a played attack shows are those of the timeline, without the second ones
 * Columbina's Lunar Domain may add, which its damage counts on average.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { rotationAttacks } from '../../rotationAttacks'
import { seenHits } from '../../seenHits'
import { play } from '../kit'

const isLunar = ({ path }: { path: readonly string[] }) =>
  path[1] === 'lunarcrystallize'
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)

const played = (text: string, members: CharacterKey[]) => {
  const sim = play(text, members)
  const listed = Object.values(rotationAttacks(sim)).flatMap(
    (list) => list?.filter(isLunar) ?? []
  )
  return {
    hits: sim.hits.filter(isLunar).length,
    counted: sum(listed.map(({ hits }) => hits)),
    seen: sum(listed.map((attack) => seenHits(attack))),
  }
}

describe('seenHits', () => {
  it('counts each Moondrift hit once in Columbina’s Lunar Domain, where the damage counts 1.33', () => {
    const { hits, counted, seen } = played(
      'Columbina Q E -> Zhongli hE N1 -> Zibai E 4[N4 E]',
      ['Zibai', 'Zhongli', 'Columbina']
    )
    expect(hits).toBeGreaterThan(5)
    expect(seen).toBeCloseTo(hits, 1)
    expect(counted).toBeCloseTo(hits * 1.33, 1)
  })

  it('leaves the other attacks as they are', () => {
    const attack: TeamOptAttack = {
      path: ['reaction', 'lunarcrystallize'],
      hits: 1.33,
      hitMode: 'avgHit',
      reactionContributors: ['Zibai'],
    }
    const domain = {
      owner: 'Columbina' as const,
      path: ['Columbina', 'burstDomain'],
    }
    expect(seenHits(attack)).toBe(1.33)
    expect(seenHits(attack, true)).toBeCloseTo(1)
    expect(
      seenHits({ ...attack, limits: [{ ...domain, hits: 0 }] }, true)
    ).toBe(1.33)
    expect(
      seenHits({ ...attack, states: [{ ...domain, value: 'on' }] })
    ).toBeCloseTo(1)
    const byHand = { ...attack, reactionContributors: undefined }
    expect(seenHits(byHand, true)).toBe(1.33)
    expect(
      seenHits({ ...attack, path: ['reaction', 'overloaded'] }, true)
    ).toBe(1.33)
  })
})
