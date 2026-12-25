// juanlab: three teams for Stygian Onslaught, tests of which team to estimate next
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allLocationCharacterKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { Scored, Waiting } from './nextTeam'
import {
  guessTeam,
  nextTeam,
  OPTIMISM,
  placesOf,
  SLOPE_MAX,
  slopeOf,
} from './nextTeam'
import { teamId } from './sharing'
import { bestTrio } from './trio'

type Times = (number | undefined)[]

const waitingOf = (members: CharacterKey[], score = 0): Waiting => ({
  id: teamId(members[0]!, members),
  main: members[0]!,
  characters: members.map(charKeyToLocCharKey),
  score,
})
const triedOf = (
  members: CharacterKey[],
  seconds: Times,
  score = 0
): Scored => {
  const { id, main, characters } = waitingOf(members)
  return {
    team: {
      id,
      main,
      characters,
      gear: [],
      seconds,
      full: seconds.map(() => false),
      erShort: false,
      unowned: false,
    },
    score,
  }
}
/** The next team after the best trio of those tried */
const next = (tried: Scored[], waiting: Waiting[]) =>
  nextTeam(tried, waiting, bestTrio(tried.map((t) => t.team)))

describe('placesOf', () => {
  it('places follow the scores of the known candidates only', () => {
    const tried = [
      triedOf(['HuTao', 'Yelan'], [], 1490),
      // (another main has places of its own)
      triedOf(['Neuvillette', 'Furina'], [], 1495),
    ]
    const waiting = [
      waitingOf(['HuTao', 'Amber'], 400),
      waitingOf(['HuTao', 'Xingqiu'], 1500),
    ]
    expect(Object.fromEntries(placesOf(tried, waiting))).toEqual({
      'HuTao:HuTao|Xingqiu': 0,
      'HuTao:HuTao|Yelan': 1,
      'HuTao:Amber|HuTao': 2,
      'Neuvillette:Furina|Neuvillette': 0,
    })
  })

  it('a tie goes by id', () => {
    const tied = (['Yelan', 'Amber', 'Xingqiu'] as const).map((k) =>
      waitingOf(['HuTao', k], 7)
    )
    for (const waiting of [tied, [...tied].reverse()])
      expect(Object.fromEntries(placesOf([], waiting))).toEqual({
        'HuTao:Amber|HuTao': 0,
        'HuTao:HuTao|Xingqiu': 1,
        'HuTao:HuTao|Yelan': 2,
      })
  })
})

describe('slopeOf', () => {
  /** Of each main's teams [place, time against the first boss] */
  const slope = (
    ...mains: [place: number, seconds: number | undefined][][]
  ) => {
    const keys: CharacterKey[] = ['HuTao', 'Neuvillette']
    const supports: CharacterKey[] = ['Yelan', 'Xingqiu', 'Zhongli']
    const places = new Map<string, number>()
    const tried = mains.flatMap((teams, m) =>
      teams.map(([place, seconds], i) => {
        const made = triedOf(
          [keys[m]!, supports[i]!],
          [seconds, undefined, undefined]
        )
        places.set(made.team.id, place)
        return made
      })
    )
    return slopeOf(tried, places)
  }
  const later = (by: number) => 100 * Math.exp(by)

  it('the slope: pooled, never under 0 nor over 0.05', () => {
    expect(
      slope(
        [
          [0, 100],
          [2, later(0.06)],
        ],
        [
          [0, 100],
          [2, later(0.06)],
        ]
      )
    ).toBeCloseTo(0.03, 10)
    expect(
      slope([
        [0, 100],
        [2, later(-0.06)],
      ])
    ).toBe(0)
    expect(
      slope([
        [0, 100],
        [2, later(0.3)],
      ])
    ).toBe(SLOPE_MAX)
    expect(slope([[0, 100]], [[3, 200]])).toBe(0)
    expect(slope()).toBe(0)
  })

  it('each main about its own mean, the farther places weighing more', () => {
    // (one main is twice as slow: no slope of its own)
    expect(
      slope(
        [
          [0, 100],
          [2, later(0.06)],
        ],
        [
          [5, 200],
          [7, 200 * Math.exp(0.06)],
        ]
      )
    ).toBeCloseTo(0.03, 10)
    // least squares: (2 * 0.04 + 8 * 0.01) / (2 + 8)
    expect(
      slope(
        [
          [0, 100],
          [2, later(0.08)],
        ],
        [
          [0, 100],
          [4, later(0.04)],
        ]
      )
    ).toBeCloseTo(0.016, 10)
  })

  it('times that are unknown do not count', () => {
    expect(
      slope([
        [0, 100],
        [1, undefined],
        [2, later(0.06)],
      ])
    ).toBeCloseTo(0.03, 10)
    expect(
      slope([
        [0, 100],
        [1, Number.NaN],
      ])
    ).toBe(0)
  })
})

describe('guessTeam', () => {
  const guess = (waiting: Waiting, tried: Scored[], slope = 0) =>
    guessTeam(waiting, tried, placesOf(tried, [waiting]), slope)

  it('a team not tried is guessed at 0.9 of its main’s best, boss by boss', () => {
    const tried = [triedOf(['HuTao', 'Yelan'], [100, 200, undefined], 2)]
    const waiting = waitingOf(['HuTao', 'Xingqiu'], 1)
    const guessed = guess(waiting, tried)
    expect(guessed).toEqual({
      id: waiting.id,
      main: 'HuTao',
      characters: waiting.characters,
      gear: [],
      seconds: [
        expect.closeTo(90 * 1.00001, 9),
        expect.closeTo(180 * 1.00001, 9),
        // (none known: the longest a fight may take)
        expect.closeTo(600 * 1.00001, 9),
      ],
      full: [false, false, false],
      erShort: false,
      unowned: false,
    })
    expect(OPTIMISM).toBe(0.9)
    expect(guess(waitingOf(['Neuvillette', 'Furina']), tried).seconds).toEqual([
      600, 600, 600,
    ])
  })

  it('a boss it cannot beat: no time guessed, whatever its main’s teams give', () => {
    const tried = [triedOf(['HuTao', 'Yelan'], [100, 100, 100], 2)]
    const waiting = waitingOf(['HuTao', 'Xingqiu'], 1)
    const { seconds } = guess({ ...waiting, beats: [true, true, false] }, tried)
    expect(seconds.map((s) => s !== undefined)).toEqual([true, true, false])
  })

  it('a time of 0 or less is no time', () => {
    const tried = [
      triedOf(['HuTao', 'Yelan'], [0, -5, 100], 9),
      triedOf(['HuTao', 'Zhongli'], [0, 200, 110], 8),
    ]
    const waiting = waitingOf(['HuTao', 'Xingqiu'], 10)
    expect(guess(waiting, tried).seconds).toEqual([
      600,
      expect.closeTo(180, 9),
      expect.closeTo(90, 9),
    ])
    // (and the slope is of the others)
    expect(slopeOf(tried, placesOf(tried, []))).toBe(SLOPE_MAX)
  })

  it('from the team that gives the least, by how far their places are', () => {
    const tried = [
      triedOf(['HuTao', 'Yelan'], [100, 100, Number.NaN], 9),
      triedOf(['HuTao', 'Zhongli'], [101, 150, 300], 8),
    ]
    const { seconds } = guess(waitingOf(['HuTao', 'Xingqiu'], 7), tried, 0.05)
    const place = OPTIMISM * (1 + 2e-5)
    // (against the first boss, the slower team is one place nearer)
    expect(seconds[0]).toBeCloseTo(place * 101 * Math.exp(0.05), 9)
    expect(seconds[1]).toBeCloseTo(place * 100 * Math.exp(0.1), 9)
    expect(seconds[2]).toBeCloseTo(place * 300 * Math.exp(0.05), 9)
  })
})

describe('nextTeam', () => {
  it('the waiting team of the best guessed trio', () => {
    const tried = [
      triedOf(['HuTao', 'Bennett', 'Yelan'], [90, 90, 90], 2),
      triedOf(['Neuvillette', 'Bennett', 'Furina'], [90, 90, 90], 2),
      triedOf(['RaidenShogun', 'Bennett', 'Xiangling'], [90, 90, 90], 2),
    ]
    expect(bestTrio(tried.map((t) => t.team))!.covered).toBe(1)
    const free = waitingOf(['RaidenShogun', 'Chevreuse', 'Fischl'], 1)
    expect(next(tried, [free])).toBe(free.id)
  })

  // Each waiting team holds a character of the other main's team in the trio: only both together go
  const huTao = triedOf(['HuTao', 'Yelan'], [110, 500, 500], 2)
  const neuvillette = triedOf(['Neuvillette', 'Furina'], [500, 105, 500], 2)
  const raiden = triedOf(['RaidenShogun', 'Xiangling'], [500, 500, 100], 2)
  const other = ['HuTao', 'Furina'] satisfies CharacterKey[]
  const partner = waitingOf(['Neuvillette', 'Yelan'], 1)
  const trio = [huTao, neuvillette, raiden]

  it('two teams to change at once', () => {
    // (the first boss takes the longest)
    expect(next(trio, [partner, waitingOf(other, 1)])).toBe(
      teamId('HuTao', other)
    )
    // neither goes alone
    expect(next(trio, [partner])).toBeUndefined()
    expect(next(trio, [waitingOf(other, 1)])).toBeUndefined()
  })

  it('the partner after it, only while the trio still gains', () => {
    const slower = triedOf(other, [140, 500, 500], 1)
    expect(next([...trio, slower], [partner])).toBeUndefined()
    const near = triedOf(other, [111, 500, 500], 1)
    expect(next([...trio, near], [partner])).toBe(partner.id)
  })

  it('for a boss without a team first', () => {
    const tried = [
      triedOf(['HuTao', 'Yelan'], [400, undefined, undefined], 2),
      triedOf(['Neuvillette', 'Yelan'], [undefined, 450, undefined], 2),
    ]
    // (the first boss has a team, though a slow one)
    const chosen = waitingOf(['Neuvillette', 'Furina'], 1)
    const faster = waitingOf(['HuTao', 'Xingqiu'], 1)
    expect(next(tried, [faster, chosen])).toBe(chosen.id)
  })

  it('nothing waiting helps: undefined', () => {
    expect(
      next(trio, [
        waitingOf(['HuTao', 'Furina', 'Xiangling'], 1),
        waitingOf(['Neuvillette', 'Yelan', 'Xiangling'], 1),
        waitingOf(['RaidenShogun', 'Yelan', 'Furina'], 1),
      ])
    ).toBeUndefined()
    expect(next(trio, [])).toBeUndefined()
  })

  it('a main whose tried teams have no known time is still named while a boss has no team', () => {
    const none: Times = [undefined, undefined, undefined]
    const failed = triedOf(['Neuvillette', 'Bennett'], none, 9)
    const free = waitingOf(['Neuvillette', 'Zhongli'], 1)
    expect(next([huTao, raiden, failed], [free])).toBe(free.id)
    // (of two, the one of the better place)
    const better = waitingOf(['Neuvillette', 'Jean'], 2)
    expect(next([huTao, raiden, failed], [free, better])).toBe(better.id)
    // (one of a main with nothing tried too)
    expect(next([], [partner])).toBe(partner.id)
    // once every boss has a team it is not
    const chasca = triedOf(['Chasca', 'Bennett'], none, 9)
    expect(
      next([...trio, chasca], [waitingOf(['Chasca', 'Zhongli'], 1)])
    ).toBeUndefined()
  })

  it('a team already tried is never named', () => {
    const slow = triedOf(['Neuvillette', 'Furina'], [90, 90, 90], 3)
    // (else it would be guessed at 45 s)
    const hint = triedOf(['Neuvillette', 'Yelan', 'Xiangling'], [50, 50, 50], 1)
    expect(
      next(
        [huTao, raiden, slow, hint],
        [waitingOf(['Neuvillette', 'Furina'], 1)]
      )
    ).toBeUndefined()
    expect(next(trio, [waitingOf(['HuTao', 'Yelan'], 2)])).toBeUndefined()
  })

  it('the same characters under two mains are two teams', () => {
    const tried = [
      triedOf(['HuTao', 'Yelan'], [102, undefined, undefined], 2),
      triedOf(['Furina', 'Yelan'], [undefined, undefined, 100], 2),
    ]
    const ofHuTao = waitingOf(['HuTao', 'Furina'], 1)
    const ofFurina = waitingOf(['Furina', 'HuTao'], 1)
    expect(placesOf(tried, [ofHuTao, ofFurina])).toEqual(
      new Map([
        [tried[0]!.team.id, 0],
        [tried[1]!.team.id, 0],
        [ofHuTao.id, 1],
        [ofFurina.id, 1],
      ])
    )
    expect(next(tried, [ofHuTao, ofFurina])).toBe(ofFurina.id)
    // (tried and slow, it leaves the other its turn)
    const slow = triedOf(['Furina', 'HuTao'], [undefined, undefined, 130], 1)
    expect(next([...tried, slow], [ofHuTao])).toBe(ofHuTao.id)
  })

  /** Teams of four of five mains, each with 24 pieces when tried */
  function many(triedCount: number, waitingCount: number) {
    let state = 7
    const below = (n: number) => {
      state = (state * 48271) % 2147483647
      return state % n
    }
    const mains: CharacterKey[] = [
      'HuTao',
      'Neuvillette',
      'RaidenShogun',
      'Chasca',
      'Wanderer',
    ]
    const others = allLocationCharacterKeys
      .filter((k) => k !== 'Traveler' && !mains.includes(k))
      .slice(0, 20) as CharacterKey[]
    const made = new Map<string, CharacterKey[]>()
    while (made.size < triedCount + waitingCount) {
      const members = new Set([mains[below(5)]!])
      while (members.size < 4) members.add(others[below(others.length)]!)
      made.set([...members].sort().join(), [...members])
    }
    const teams = [...made.values()]
    const score = () => 1000 + below(50)
    return {
      tried: teams.slice(0, triedCount).map((members): Scored => {
        const { team, score: s } = triedOf(
          members,
          [0, 1, 2].map(() => 80 + below(1500) / 10),
          score()
        )
        const gear = Array.from({ length: 24 }, () => `artifact_${below(400)}`)
        return { team: { ...team, gear }, score: s }
      }),
      waiting: teams.slice(triedCount).map((m) => waitingOf(m, score())),
    }
  }

  it('the same answer whatever the order of its lists', () => {
    const { tried, waiting } = many(20, 60)
    const chosen = next(tried, waiting)
    expect(waiting.map((w) => w.id)).toContain(chosen)
    for (let turn = 1; turn < 20; turn++) {
      const turned = <T>(list: T[]) => [
        ...list.slice(turn),
        ...list.slice(0, turn),
      ]
      expect(next(turned(tried).reverse(), turned(waiting))).toBe(chosen)
      const places = placesOf(tried, waiting)
      expect(slopeOf(turned(tried), places)).toBe(slopeOf(tried, places))
    }
  })

  it('240 waiting and 80 tried in under 100 ms', () => {
    const { tried, waiting } = many(80, 240)
    const trio = bestTrio(tried.map((t) => t.team))
    const from = performance.now()
    const chosen = nextTeam(tried, waiting, trio)
    expect(performance.now() - from).toBeLessThan(100)
    expect(waiting.map((w) => w.id)).toContain(chosen)
  })
})
