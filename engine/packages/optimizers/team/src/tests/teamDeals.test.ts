import { describe, expect, it } from 'vitest'
import type { Bidder, Offer } from '../teamDeals'
import { settleOffers } from '../teamDeals'
import { numbers } from './smallTeam'

const NOW = 1000
const bidderOf = (offers: readonly Offer[]): Bidder => ({
  damageNow: NOW,
  bestWithout: (pieces, kinds) =>
    offers
      .filter(
        ({ build, kind }) =>
          !kinds.includes(kind) && !build.some((i) => pieces.includes(i))
      )
      .reduce<Offer | undefined>(
        (a, b) => (a && a.worth >= b.worth ? a : b),
        undefined
      ),
})
/** Every way to give each member one of its offers, no piece or copy twice */
const dealsOf = (
  lists: readonly (readonly Offer[])[],
  copiesOf: (kind: number) => number
) =>
  lists
    .reduce<Offer[][]>(
      (deals, offers) =>
        deals.flatMap((deal) => offers.map((offer) => [...deal, offer])),
      [[]]
    )
    .filter((deal) => {
      const pieces = deal.flatMap(({ build }) => build)
      return (
        new Set(pieces).size === pieces.length &&
        deal.every(
          ({ kind }) =>
            deal.filter((offer) => offer.kind === kind).length <= copiesOf(kind)
        )
      )
    })
const worthOf = (deal: readonly Offer[]) =>
  deal.reduce((sum, { worth }) => sum + worth - NOW, NOW)

describe('the offers of all members that go together', () => {
  it('are the best there are, of every way to choose them', () => {
    const next = numbers(17)
    const pick = (n: number) => Math.floor(next() * n)
    let clashes = 0
    let none = 0
    for (let run = 0; run < 300; run++) {
      const copies = [1, 1, 2, 3]
      const lists = Array.from({ length: 2 + pick(3) }, () =>
        Array.from({ length: 2 + pick(5) }, () => ({
          kind: pick(copies.length),
          build: [pick(4), 10 + pick(4), 20 + pick(4)],
          worth: NOW + 200 * next(),
          miss: 0,
        }))
      )
      const all = dealsOf(lists, (kind) => copies[kind])
      const found = settleOffers(lists.map(bidderOf), (kind) => copies[kind])
      if (!all.length) {
        none++
        expect(found).toEqual([])
        continue
      }
      const best = all.reduce((a, b) => (worthOf(b) > worthOf(a) ? b : a))
      const alone = lists.map((offers) => bidderOf(offers).bestWithout([], [])!)
      if (worthOf(alone) > worthOf(best)) clashes++
      expect(found[0]).toEqual({
        kinds: best.map(({ kind }) => kind),
        team: best.map(({ build }) => build),
      })
    }
    expect(clashes).toBeGreaterThan(100)
    expect(none).toBeGreaterThan(0)
  })

  it('leave a piece to whom it is worth most over the next best', () => {
    const offer = (worth: number, ...build: number[]) => ({
      kind: 0,
      build,
      worth: NOW + worth,
      miss: 0,
    })
    const [{ team }] = settleOffers(
      [
        bidderOf([offer(90, 1), offer(80, 2)]),
        bidderOf([offer(60, 1), offer(10, 3)]),
      ],
      () => 2
    )
    expect(team).toEqual([[2], [1]])
  })

  it('count what an offer misses of its requirements', () => {
    const offer = (worth: number, miss: number, i: number) => ({
      kind: 0,
      build: [i],
      worth: NOW + worth,
      miss,
    })
    const wants = (offers: Offer[]): Bidder => ({
      damageNow: NOW,
      bestWithout: (pieces) =>
        offers.find(({ build }) => !pieces.includes(build[0])),
    })
    const [{ team }] = settleOffers(
      [
        wants([offer(50, 0, 1), offer(40, 0.2, 2)]),
        wants([offer(90, 0, 1), offer(5, 0, 3)]),
      ],
      () => 2
    )
    expect(team).toEqual([[1], [3]])
  })
})
