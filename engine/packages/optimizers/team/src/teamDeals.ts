import { notEmpty } from '@genshin-optimizer/common/util'
import { MISS_PRICE } from './teamStand'
import type { Team } from './wholeTeam'

const LOW = Number.NEGATIVE_INFINITY
/** Deals looked at, at most, and how many good ones are wanted */
const MOST_DEALS = 300
const WANTED = 4
/** Clashes of a deal compared: the one that costs the team most is settled first */
const CLASHES = 3
/** Clashes settled one after the other when no deal was found in time */
const LAST_CLASHES = 60

/** A weapon and a build for one member beside the rest of the team as it is */
export interface Offer {
  kind: number
  build: readonly number[]
  /** The team's damage with it, less what it costs the teammates to meet their requirements */
  worth: number
  /** What it misses of the member's own requirements */
  miss: number
}
/** A member's best offers, some pieces and kinds of weapon left to its teammates */
export interface Bidder {
  damageNow: number
  bestWithout: (
    pieces: readonly number[],
    kinds: readonly number[]
  ) => Offer | undefined
}
/** An offer for every member, no piece in two of them */
export interface Deal {
  kinds: readonly number[]
  team: Team
}

type Lists = readonly (readonly number[])[]
interface Node {
  /** What each member goes without */
  pieces: Lists
  kinds: Lists
  offers: readonly Offer[]
  sum: number
}

/** `lists` with `x` in those of `who` */
const withIn = (lists: Lists, who: readonly number[], x: number): Lists =>
  lists.map((list, m) =>
    who.includes(m) && !list.includes(x)
      ? [...list, x].sort((a, b) => a - b)
      : list
  )
/** Who wants each thing */
const wantersOf = (wanted: Lists) => {
  const who = new Map<number, number[]>()
  for (const [m, list] of wanted.entries())
    for (const x of list) who.set(x, [...(who.get(x) ?? []), m])
  return [...who]
}
const bestOf = (nodes: readonly (Node | undefined)[]) =>
  nodes.reduce((a, b) => (b && !(a && a.sum >= b.sum) ? b : a), undefined)

/**
 * The best offers of all members that go together: where two want a piece, or more want a weapon
 * than there are copies, one goes without, whichever costs the team least.
 */
export function settleOffers(
  bidders: readonly Bidder[],
  copiesOf: (kind: number) => number
): Deal[] {
  const [{ damageNow }] = bidders
  const solve = (pieces: Lists, kinds: Lists): Node | undefined => {
    const offers: Offer[] = []
    let sum = damageNow
    for (const [m, bidder] of bidders.entries()) {
      const offer = bidder.bestWithout(pieces[m], kinds[m])
      if (!offer) return undefined
      offers.push(offer)
      sum += offer.worth - damageNow - MISS_PRICE * offer.miss * damageNow
    }
    return { pieces, kinds, offers, sum }
  }
  /** Each clash's ways out (none: its offers go together), the weapons' first */
  const clashesIn = ({ kinds, offers, pieces }: Node) => {
    const short = wantersOf(offers.map(({ kind }) => [kind])).find(
      ([kind, who]) => who.length > copiesOf(kind)
    )
    if (short) {
      const [kind, who] = short
      return [() => who.map((m) => solve(pieces, withIn(kinds, [m], kind)))]
    }
    return wantersOf(offers.map(({ build }) => build))
      .filter(([, who]) => who.length > 1)
      .map(
        ([i, who]) =>
          () =>
            who.map((m) =>
              solve(
                withIn(
                  pieces,
                  who.filter((n) => n !== m),
                  i
                ),
                kinds
              )
            )
      )
  }

  const nothing = bidders.map((): readonly number[] => [])
  const open = [solve(nothing, nothing)].filter(notEmpty)
  const settled: Node[] = []
  for (
    let deals = 0;
    open.length && deals < MOST_DEALS && settled.length < WANTED;
    deals++
  ) {
    const node = bestOf(open)!
    open[open.indexOf(node)] = open[open.length - 1]
    open.pop()
    const clashes = clashesIn(node)
    if (!clashes.length) {
      settled.push(node)
      continue
    }
    const waysOut = clashes.slice(0, CLASHES).map((ways) => ways())
    const sumOf = (ways: (typeof waysOut)[number]) => bestOf(ways)?.sum ?? LOW
    open.push(
      ...waysOut
        .reduce((a, b) => (sumOf(b) < sumOf(a) ? b : a))
        .filter(notEmpty)
    )
  }
  if (!settled.length) {
    let node = bestOf(open)
    for (let i = 0; node && i < LAST_CLASHES; i++) {
      const [ways] = clashesIn(node)
      if (!ways) {
        settled.push(node)
        break
      }
      node = bestOf(ways())
    }
  }
  return settled.map(({ offers }) => ({
    kinds: offers.map(({ kind }) => kind),
    team: offers.map(({ build }) => build),
  }))
}
