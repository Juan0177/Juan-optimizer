import { describe, expect, it } from 'vitest'
import { contentHash } from '../contentHash'

/** Made-up values in the shape of a play's attacks, their buff states shared between them */
function attacks(random: () => number) {
  const of = <T>(options: readonly T[]) =>
    options[Math.floor(random() * options.length)]
  const states = Array.from({ length: 6 }, (_, i) => ({
    owner: of(['Furina', 'Yelan', 'Mualani']),
    path: [of(['Furina', 'Instructor']), `state${i}`],
    value: `${Math.floor(random() * 300)}`,
  }))
  return Array.from({ length: 1 + Math.floor(random() * 6) }, () => ({
    path: ['skill', of(['dmg', 'press', 'hold'])],
    hits: random() * 3,
    crit: of([true, false, undefined]),
    at: of([null, -random(), Math.floor(random() * 9)]),
    states: states.filter(() => random() < 0.5),
  }))
}

describe("a content's hash", () => {
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }

  it('is that of its JSON, shared parts or not', () => {
    for (let i = 0; i < 300; i++) {
      const value = attacks(random)
      expect(contentHash(JSON.parse(JSON.stringify(value)))).toBe(
        contentHash(value)
      )
    }
    expect(contentHash({ a: undefined, b: -0 })).toBe(contentHash({ b: 0 }))
    expect(contentHash([undefined])).toBe(contentHash([null]))
    expect(contentHash(undefined)).toBe(contentHash(null))
  })

  it('tells contents apart', () => {
    const values = [
      ...[null, true, false, 0, 1, -1, 1 + Number.EPSILON, 1e300, '', '0', '1'],
      ...[[], {}, [[]], [{}], [0], [0, 0], [[0], 0], [0, [0]], [[0, 0]]],
      ...[{ a: 1 }, { b: 1 }, { a: 1, b: 1 }, { b: 1, a: 1 }, { a: [1] }],
      // (what two signs or two high bits turned over must not undo)
      ...[
        [1, 2],
        [-1, 2],
        [1, -2],
        [-1, -2],
        [2, 1],
      ],
      ...['ab', 'ba', ['a', 'b'], ['ab', ''], ['', 'ab'], { ab: '' }],
    ]
    expect(new Set(values.map(contentHash)).size).toBe(values.length)
    const seen = new Map<string, string>()
    for (let i = 0; i < 20_000; i++) {
      const value = attacks(random)
      const json = JSON.stringify(value)
      const hash = contentHash(value)
      expect(seen.get(hash) ?? json).toBe(json)
      seen.set(hash, json)
    }
  })
})
