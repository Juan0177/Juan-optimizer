// juanlab: three teams for Stygian Onslaught, tests of the best trio
import type { LocationCharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allLocationCharacterKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { alternatives, bestTrio, fits } from './trio'
import type { TimedTeam, Trio } from './types'
import { BOSS_SECONDS } from './types'

type Times = (number | undefined)[]

/** A team with a character of its own, unless given */
const team = (
  id: string,
  seconds: Times,
  over: Partial<TimedTeam> = {}
): TimedTeam => ({
  id,
  main: 'HuTao',
  characters: [`only ${id}` as LocationCharacterKey],
  gear: [],
  seconds,
  full: seconds.map(() => false),
  erShort: false,
  unowned: false,
  ...over,
})
const ids = (trio: Trio | undefined) => trio?.teams.map((t) => t?.id)

/** Seeded (mulberry32) */
function randomOf(seed: number) {
  let a = seed
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, below: (n: number) => Math.floor(next() * n) }
}

describe('fits', () => {
  it('TravelerAnemo and TravelerGeo never fit', () => {
    const anemo = team('a', [], {
      characters: ['HuTao', charKeyToLocCharKey('TravelerAnemo')],
    })
    const geo = team('b', [], {
      characters: ['Yelan', charKeyToLocCharKey('TravelerGeo')],
    })
    expect(fits(anemo, geo)).toBe(false)
  })

  it('a shared artifact id never fits', () => {
    const a = team('a', [], { gear: ['weapon_1', 'artifact_1'] })
    const b = team('b', [], { gear: ['weapon_2', 'artifact_1'] })
    expect(fits(a, b)).toBe(false)
  })

  it('disjoint teams fit', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) =>
      team(id, [], { gear: [`weapon_${id}`] })
    ) as [TimedTeam, TimedTeam, TimedTeam]
    expect([fits(a, b), fits(b, c), fits(a, c)]).toEqual([true, true, true])
  })
})

describe('bestTrio', () => {
  it('gives each team the boss that lowers the total', () => {
    const trio = bestTrio([
      team('c', [200, 200, 80]),
      team('a', [60, 200, 200]),
      team('b', [200, 70, 200]),
    ])
    expect(ids(trio)).toEqual(['a', 'b', 'c'])
    expect(trio).toMatchObject({ beaten: 3, covered: 3, total: 210 })
  })

  it('three bosses at 119 s come before 50 + 50 + 130', () => {
    const fast = [
      team('x', [50, undefined, undefined], { gear: ['p'] }),
      team('y', [undefined, 50, undefined], { gear: ['q'] }),
      team('z', [undefined, undefined, 130]),
    ]
    expect(bestTrio(fast)).toMatchObject({ beaten: 2, total: 230 })
    const trio = bestTrio([
      ...fast,
      team('s0', [119, undefined, undefined]),
      team('s1', [undefined, 119, undefined]),
      // (goes with neither of the fast ones)
      team('s2', [undefined, undefined, 119], { gear: ['p', 'q'] }),
    ])
    expect(ids(trio)).toEqual(['s0', 's1', 's2'])
    expect(trio).toMatchObject({ beaten: 3, total: 357 })
  })

  it('a faster team sharing a character loses to a slower one that fits', () => {
    const trio = bestTrio([
      team('a', [40, 300, 300], { characters: ['HuTao', 'Bennett'] }),
      team('fast', [300, 50, 300], { characters: ['Yelan', 'Bennett'] }),
      team('slow', [300, 90, 300], { characters: ['Yelan', 'Xingqiu'] }),
      team('c', [300, 300, 60]),
    ])
    expect(ids(trio)).toEqual(['a', 'slow', 'c'])
  })

  it('an unknown time is not assigned while another choice exists', () => {
    const trio = bestTrio([
      team('a', [undefined, 90, 90]),
      team('b', [100, 100, 100]),
      team('c', [100, 100, 100]),
    ])
    expect(trio!.teams[0]!.id).not.toBe('a')
    expect(trio).toMatchObject({ beaten: 3, total: 290 })
  })

  it('a boss no team has a time for stays without one', () => {
    const trio = bestTrio([
      team('a', [undefined, 90, 90]),
      team('b', [undefined, 80, 100]),
      team('c', [undefined, 100, 100]),
    ])
    expect(ids(trio)).toEqual([undefined, 'b', 'a'])
    expect(trio).toMatchObject({ beaten: 2, covered: 2, total: undefined })
  })

  it('two compatible teams only: two bosses covered, no total', () => {
    const trio = bestTrio([
      team('a', [60, 100, 100]),
      team('b', [100, 70, 100]),
      team('b2', [100, 100, 100], { characters: ['only b' as 'HuTao'] }),
    ])!
    expect(ids(trio)).toEqual(['a', 'b', undefined])
    expect(trio).toMatchObject({ covered: 2, total: undefined })
  })

  it('two beaten and one uncovered beats three covered with one beaten', () => {
    const trio = bestTrio([
      team('a', [100, undefined, undefined], { gear: ['x'] }),
      team('b', [undefined, 100, undefined], { gear: ['y'] }),
      team('c', [undefined, undefined, 130], { gear: ['x'] }),
      team('d', [130, undefined, undefined]),
    ])
    expect(ids(trio)).toEqual(['a', 'b', undefined])
    expect(trio).toMatchObject({ beaten: 2, covered: 2 })
  })

  it('of as many beaten, those short of Energy Recharge come after', () => {
    const trio = bestTrio(
      [team('short', [50], { erShort: true }), team('slow', [110])],
      1
    )
    expect(ids(trio)).toEqual(['slow'])
    expect(
      ids(
        bestTrio([team('short', [50], { erShort: true }), team('m', [121])], 1)
      )
    ).toEqual(['short'])
  })

  it('then those on a weapon not owned, before the time', () => {
    const unowned = team('unowned', [50], { unowned: true })
    expect(ids(bestTrio([unowned, team('slow', [110])], 1))).toEqual(['slow'])
    // (short of Energy Recharge is worse, and a boss missed worse still)
    const short = team('short', [40], { erShort: true })
    expect(ids(bestTrio([unowned, short], 1))).toEqual(['unowned'])
    expect(ids(bestTrio([unowned, team('m', [121])], 1))).toEqual(['unowned'])
  })

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    0,
    -1,
  ])('a time of %s is unknown', (time) => {
    expect(bestTrio([team('a', [time, time, time])])).toBeUndefined()
    const trio = bestTrio([
      team('a', [time, 90, 95]),
      team('b', [80, 100, 100]),
    ])
    expect(ids(trio)).toEqual(['b', 'a', undefined])
    expect(trio).toMatchObject({ beaten: 2, covered: 2, total: undefined })
  })

  it('exactly the limit is beaten', () => {
    expect(bestTrio([team('a', [BOSS_SECONDS])], 1)!.beaten).toBe(1)
    expect(bestTrio([team('a', [BOSS_SECONDS + 0.1])], 1)!.beaten).toBe(0)
  })

  it('no team, or none of known time: no trio', () => {
    expect(bestTrio([])).toBeUndefined()
    expect(
      bestTrio([team('a', [undefined, undefined, undefined])])
    ).toBeUndefined()
  })

  it('is the same whatever the order of the teams', () => {
    const teams = ['a', 'b', 'c', 'd'].map((id) => team(id, [90, 90, 90]))
    expect(ids(bestTrio(teams))).toEqual(['a', 'b', 'c'])
    expect(ids(bestTrio([...teams].reverse()))).toEqual(['a', 'b', 'c'])
  })

  /** The order of trios as the brief has it: what is less comes first */
  const rankOf = (teams: (TimedTeam | undefined)[]) => {
    const times = teams.flatMap((t, i) => (t ? [t.seconds[i]!] : []))
    return [
      -times.filter((s) => s <= BOSS_SECONDS).length,
      -times.length,
      teams.filter((t) => t?.erShort).length,
      teams.filter((t) => t?.unowned).length,
      times.reduce((a, b) => a + b, 0),
      ...teams.map((t) => t?.id ?? ''),
    ]
  }
  const isLess = (a: (number | string)[], b: (number | string)[]) => {
    const i = a.findIndex((x, at) => x !== b[at])
    return i >= 0 && a[i]! < b[i]!
  }
  function bruteForce(teams: TimedTeam[]) {
    let best: (TimedTeam | undefined)[] = [undefined, undefined, undefined]
    const options = [undefined, ...teams]
    const go = (a?: TimedTeam, b?: TimedTeam) => !a || !b || fits(a, b)
    for (const a of options)
      for (const b of options)
        for (const c of options) {
          const trio = [a, b, c]
          if (
            trio.some(
              (t, i) =>
                t &&
                !(t.seconds[i]! > 0 && t.seconds[i]! < Number.POSITIVE_INFINITY)
            )
          )
            continue
          if (!go(a, b) || !go(b, c) || !go(a, c)) continue
          if (isLess(rankOf(trio), rankOf(best))) best = trio
        }
    return best
  }

  it('gives what trying every trio gives (600 seeded cases)', () => {
    const seen = { empty: 0, partial: 0, whole: 0 }
    for (let seed = 1; seed <= 600; seed++) {
      const { next, below } = randomOf(seed)
      const pool = allLocationCharacterKeys.slice(0, 5 + below(16))
      // (few distinct times: many ties)
      const step = seed % 2 ? 30 : 0.1
      const teams = Array.from({ length: below(12) }, (_, i) =>
        team(
          `t${String(i).padStart(2, '0')}`,
          [0, 1, 2].map(() =>
            next() < 0.25
              ? [undefined, 0, Number.NaN, Number.POSITIVE_INFINITY][below(4)]
              : 60 + below(Math.round(150 / step)) * step
          ),
          {
            characters: Array.from(
              { length: 1 + below(4) },
              () => pool[below(pool.length)]!
            ),
            gear: next() < 0.3 ? [`artifact_${below(4)}`] : [],
            erShort: next() < 0.3,
            unowned: next() < 0.3,
          }
        )
      )
      const best = bruteForce(teams)
      const found = bestTrio(teams)
      const count = best.filter(Boolean).length
      if (!count) expect(found, `seed ${seed}`).toBeUndefined()
      else {
        const rank = rankOf(best)
        const total = rank[4]
        expect(ids(found), `seed ${seed}`).toEqual(best.map((t) => t?.id))
        expect(found, `seed ${seed}`).toMatchObject({
          beaten: -rank[0]!,
          covered: count,
          total: count === 3 ? total : undefined,
        })
      }
      seen[count === 3 ? 'whole' : count ? 'partial' : 'empty']++
    }
    // (every kind of outcome came up)
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(20)
  })

  const timed = (teams: TimedTeam[]) => {
    const from = performance.now()
    const trio = bestTrio(teams)
    return { trio, ms: performance.now() - from }
  }
  /** Teams of four, `shared` of them from a few supports */
  const many = (count: number, shared: number, supports: number) => {
    const { next, below } = randomOf(7)
    const [few, rest] = [
      allLocationCharacterKeys.slice(0, supports),
      allLocationCharacterKeys.slice(supports),
    ]
    return Array.from({ length: count }, (_, i) =>
      team(
        `t${i}`,
        [0, 1, 2].map(() => 60 + 200 * next()),
        {
          characters: Array.from({ length: 4 }, (_, at) =>
            at < shared ? few[below(few.length)]! : rest[below(rest.length)]!
          ),
          gear: Array.from({ length: 18 }, () => `artifact_${below(5000)}`),
        }
      )
    )
  }

  it('80 teams in under 200 ms', () => {
    for (const teams of [
      many(80, 0, 1),
      many(80, 2, 6),
      // everyone wants the same support: no two fit
      many(80, 1, 1),
      // and all alike: nothing to abandon a branch for
      many(80, 1, 3).map((t) => ({ ...t, seconds: [90, 90, 90] })),
    ]) {
      const { trio, ms } = timed(teams)
      expect(trio).toBeDefined()
      expect(ms).toBeLessThan(200)
    }
  })
})

describe('alternatives', () => {
  const trio = bestTrio([
    team('a', [60, 200, 200], { characters: ['HuTao'] }),
    team('b', [200, 60, 200], { characters: ['Yelan'], gear: ['weapon_b'] }),
    team('c', [200, 200, 60], { characters: ['Xingqiu'] }),
  ])!
  const more = [
    ...(trio.teams as TimedTeam[]),
    team('with Yelan', [61, 300, 300], { characters: ['Yelan'] }),
    team('with a weapon of b', [62, 300, 300], { gear: ['weapon_b'] }),
    team('with Hu Tao', [90, 300, 300], { characters: ['HuTao'] }),
    team('short', [70, 300, 300], { erShort: true }),
    team('unowned', [65, 300, 300], { unowned: true }),
    team('free', [80, 300, 300]),
    team('unknown', [undefined, 300, 300]),
    team('NaN', [Number.NaN, 300, 300]),
    team('never', [Number.POSITIVE_INFINITY, 300, 300]),
    team('at once', [0, 300, 300]),
  ]

  it('go with the other two teams, the one shown left out, two at most', () => {
    const found = (max?: number) =>
      alternatives(trio, 0, more, max).map((t) => t.id)
    expect(found()).toEqual(['free', 'with Hu Tao'])
    expect(found(9)).toEqual(['free', 'with Hu Tao', 'unowned', 'short'])
  })

  it('none when no other goes with them', () => {
    expect(alternatives(trio, 2, trio.teams as TimedTeam[])).toEqual([])
  })
})
