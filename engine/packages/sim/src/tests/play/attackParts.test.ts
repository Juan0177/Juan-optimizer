/**
 * A play's samples in two parts, each part's attacks worked out where it was played, joined as if
 * they had been worked out together
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { attackBuffs, joinedAttacks } from '../../attackParts'
import { refKey } from '../../buffWindows'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import {
  simulateRotationSamples,
  summarizeSamples,
} from '../../rotationSamples'
import type { SimulationResult } from '../../simulationTypes'
import type { SimBuffOwner } from '../../types'

const members: CharacterKey[] = ['Chasca', 'Furina', 'Bennett']
const text = 'Furina E Q -> Bennett E Q -> Chasca E CA CA CA N2'
const rotation = parseRotation(
  text,
  members.map((characterKey) => ({ characterKey, name: characterKey }))
)
const { samples } = simulateRotationSamples(
  {
    rotation,
    members,
    constellations: {},
    elements: { Chasca: 'anemo', Furina: 'hydro', Bennett: 'pyro' },
    gear: {},
  },
  8
)
const playOf = (some: NonNullable<SimulationResult['samples']>) =>
  summarizeSamples(
    some.map(({ result }) => ({ probability: 1 / some.length, result }))
  )
type Current = (owner: SimBuffOwner, path: string[]) => string | undefined

/** The attacks of the first half and the other, joined, and of all of them */
function both(
  play: SimulationResult['samples'],
  current: Current,
  gear = false
) {
  const all = play!
  const parts = [all.slice(0, 4), all.slice(4)].map((some) => {
    const sim = playOf(some)
    return structuredClone({
      attacks: rotationAttacks(sim, current, [], undefined, gear),
      buffs: attackBuffs(sim, current, gear),
    })
  })
  return {
    parts,
    joined: joinedAttacks(parts),
    whole: rotationAttacks(playOf(all), current, [], undefined, gear),
  }
}
const withoutHits = (attacks: ReturnType<typeof joinedAttacks>) =>
  JSON.stringify(attacks, (key, value) => (key === 'hits' ? undefined : value))
const hitsOf = (attacks: ReturnType<typeof joinedAttacks>) =>
  Object.values(attacks).flatMap((list) => list!.map((a) => a.hits))

function expectSame({ joined, whole }: ReturnType<typeof both>) {
  expect(withoutHits(joined)).toBe(withoutHits(whole))
  const hits = hitsOf(whole)
  hitsOf(joined).forEach((n, i) => expect(n).toBeCloseTo(hits[i], 10))
}

describe('attacks of samples played apart', () => {
  it('are those of all of them', () => {
    const own = both(samples, () => undefined)
    expectSame(own)
    // (some attacks are only in one of them)
    const listed = own.parts.map((part) => hitsOf(part.attacks).length)
    expect(hitsOf(own.joined).length).toBeGreaterThan(Math.min(...listed))
  })

  it('share their lists of buff states', () => {
    const { joined } = both(samples, () => undefined)
    const lists = Object.values(joined).flatMap((l) => l!.map((a) => a.states))
    const known = lists.filter((l) => l !== undefined)
    expect(new Set(known).size).toBe(
      new Set(known.map((l) => JSON.stringify(l))).size
    )
  })

  it('say a buff that only the others had is off, where it is on by default', () => {
    // (Fanfare never came up in the first half, Fantastic Voyage in the other)
    const buffs = new Map(
      samples!.flatMap(({ result }) =>
        result.buffWindows.map((w) => [refKey(w), w] as const)
      )
    )
    const [ofFurina, ofBennett] = (['Furina', 'Bennett'] as const).map(
      (owner) => [...buffs.values()].find((w) => w.owner === owner)!
    )
    const lost = [ofFurina, ofBennett].map(refKey)
    const play = samples!.map(({ probability, result }, i) => ({
      probability,
      result: {
        ...result,
        buffWindows: result.buffWindows.filter(
          (w) => refKey(w) !== lost[i < 4 ? 0 : 1]
        ),
      },
    }))
    const on: Current = (owner, path) =>
      lost.includes(refKey({ owner, path })) ? 'on' : undefined
    const own = both(play, on)
    expectSame(own)
    const has = (part: number, key: string) =>
      own.parts[part].buffs.some((b) => refKey(b) === key)
    expect([has(0, lost[0]), has(1, lost[0])]).toEqual([false, true])
    expect([has(0, lost[1]), has(1, lost[1])]).toEqual([true, false])
    expect(withoutHits(own.joined)).toContain('"limits"')
  })
})
