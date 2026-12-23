import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { Scored } from './searchProblem'
import { layoutsOf } from './setPlans'
import { fourPieceSet } from './setRules'
import type { FoundTeam, Team, Weights, WholeTeam } from './wholeTeam'
import { NONE, pricedAt } from './wholeTeam'

/** Set changes worth a climb each time they are looked for, the likeliest ones */
const MAX_SET_CHANGES = 40
/** Sets a pair of 2-piece bonuses is chosen from */
const TWO_PIECE_SETS = 6
/** Sets of each member that are tried together with another's */
const PAIR_SETS = 4
/** What a change that misses a requirement loses by it, when changes are ranked */
const RANK_PRICE = 1
/** The price of the requirements a single piece is chosen at */
const PIECE_PRICE = 0.3
/** The first slot whose main stat varies (after the flower and the plume) */
const MAIN_STAT_SLOTS = 2

export interface TeamChange {
  team: Team
  /** The slots that make the change: `[member, slot]` */
  held?: readonly (readonly [number, number])[]
}

const slots = allArtifactSlotKeys.map((_, slot) => slot)
const likelierFirst = (x: Scored, y: Scored) =>
  pricedAt(y, RANK_PRICE) - pricedAt(x, RANK_PRICE)
const withBuild = (team: Team, m: number, build: readonly number[]) =>
  team.map((was, n) => (n === m ? build : was))
const withPiece = (build: readonly number[], slot: number, i: number) =>
  build.map((was, at) => (at === slot ? i : was))

/**
 * Changes of a team that no single piece leads to: a climb from each finds what the rest of the
 * team does with it. Their pieces are the best by the weights of the team they change.
 */
export function createTeamChanges({
  inRules,
  mayWear,
  own,
  pieces,
  scoreOf,
  twoPieceBonuses,
}: WholeTeam) {
  const setOf = (build: readonly number[]) =>
    fourPieceSet(build.flatMap((i) => (i >= 0 ? pieces[i] : [])))
  /** The 4-piece set each member wears */
  const setsOf = (team: Team) =>
    team.map((build) => setOf(build) ?? '').join('|')

  /** The piece of a slot worth most to `m` at `price` among those that `fits` allows */
  const bestIn = (
    { damage, need }: Weights[number],
    m: number,
    slot: number,
    price: number,
    fits: (i: number) => boolean
  ) => {
    let pick = NONE
    let most = Number.NEGATIVE_INFINITY
    for (const i of own[m].slots[slot]) {
      const worth = damage[i] + price * need[i]
      if (worth > most && fits(i)) {
        most = worth
        pick = i
      }
    }
    return pick
  }
  /** `team` with `i` in a slot of `m`, traded with the teammate who wears it */
  const trade = (team: Team, m: number, slot: number, i: number) => {
    const n = team.findIndex((build) => build[slot] === i)
    const worn = team[m][slot]
    if (i < 0 || (n >= 0 && !mayWear(n, worn))) return undefined
    const next = withBuild(team, m, withPiece(team[m], slot, i))
    return n < 0 ? next : withBuild(next, n, withPiece(team[n], slot, worn))
  }
  /**
   * `team` with the best build of `m` among those `buildAt` gives at each price (none: empty), of
   * the pieces no teammate wears, or `traded` with those who do
   */
  const bestBuild = (
    team: Team,
    m: number,
    weights: Weights[number],
    traded: boolean,
    buildAt: (
      price: number,
      best: (slot: number, set?: string) => number,
      worthOf: (i: number) => number
    ) => readonly number[] | undefined
  ) => {
    const taken = new Set(
      traded ? [] : team.flatMap((build, n) => (n === m ? [] : build))
    )
    let pick: FoundTeam | undefined
    for (const price of weights.prices) {
      const build = buildAt(
        price,
        (slot, set) =>
          bestIn(
            weights,
            m,
            slot,
            price,
            (i) => (!set || pieces[i].setKey === set) && !taken.has(i)
          ),
        (i) =>
          i < 0
            ? Number.NEGATIVE_INFINITY
            : weights.damage[i] + price * weights.need[i]
      )
      if (!build || build.includes(NONE)) continue
      const next = build.reduce<Team | undefined>(
        (now, i, slot) =>
          now && (now[m][slot] === i ? now : trade(now, m, slot, i)),
        team
      )
      if (!next?.every((worn, n) => worn === team[n] || inRules(n, worn)))
        continue
      const scored = scoreOf(next)
      if (!pick || likelierFirst(scored, pick) < 0) pick = scored
    }
    return pick ? [pick] : []
  }
  /** Four pieces of `set` on `m` and the best piece beside them (no `set`: the best in each slot) */
  const inSet = (
    team: Team,
    m: number,
    weights: Weights,
    set?: string,
    traded = false
  ) =>
    bestBuild(team, m, weights[m], traded, (_, best, worthOf) => {
      const beside = slots.map((slot) => best(slot))
      if (!set) return beside
      const inside = slots.map((slot) => best(slot, set))
      const more = slots.map((slot) =>
        inside[slot] < 0
          ? Number.POSITIVE_INFINITY
          : worthOf(beside[slot]) - worthOf(inside[slot])
      )
      const open = more.indexOf(Math.max(...more))
      return withPiece(inside, open, beside[open])
    })
  /** Two pieces of each of two sets on `m` and the best piece beside them */
  const inTwos = (team: Team, m: number, weights: Weights, traded = false) =>
    bestBuild(team, m, weights[m], traded, (price, best, worthOf) => {
      const beside = slots.map((slot) => best(slot))
      const sets = twoPieceBonuses(m, weights[m])
        .map(({ set, damage, need }) => ({ set, gain: damage + price * need }))
        .sort((x, y) => y.gain - x.gain)
        .slice(0, TWO_PIECE_SETS)
        .map(({ set, gain }) => ({
          gain,
          inside: slots.map((slot) => best(slot, set)),
        }))
      let build: number[] | undefined
      let most = Number.NEGATIVE_INFINITY
      for (const [j, a] of sets.entries())
        for (const b of sets.slice(j + 1))
          for (const layout of layoutsOf({ a: 0, n: 2, b: 1 })) {
            const next = slots.map((slot) => {
              if (layout.a.includes(slot)) return a.inside[slot]
              return (layout.b.includes(slot) ? b.inside : beside)[slot]
            })
            const total = next.reduce(
              (sum, i) => sum + worthOf(i),
              a.gain + b.gain
            )
            if (total > most) {
              most = total
              build = next
            }
          }
      return build
    })
  const likeliest = (changes: FoundTeam[]): TeamChange[] =>
    [...new Map(changes.map((change) => [change.team.join(), change])).values()]
      .sort(likelierFirst)
      .slice(0, MAX_SET_CHANGES)

  /** One member in another set, or in two, its teammates' pieces taken in trade or not at all */
  const setChanges = (team: Team, weights: Weights) =>
    likeliest(
      own.flatMap(({ sets }, m) =>
        [false, true].flatMap((traded) => [
          ...inTwos(team, m, weights, traded),
          ...sets
            .filter((set) => set !== setOf(team[m]))
            .flatMap((set) => inSet(team, m, weights, set, traded)),
        ])
      )
    )
  /** Two members in other sets at once, each in one of the likeliest for it */
  const pairChanges = (team: Team, weights: Weights) => {
    const options = own.map(({ sets }, m) =>
      sets
        .flatMap((set) =>
          inSet(team, m, weights, set, true).map((change) => ({ set, change }))
        )
        .sort((x, y) => likelierFirst(x.change, y.change))
        .slice(0, PAIR_SETS)
    )
    return likeliest(
      options.flatMap((first, m) =>
        first.flatMap(({ change }) =>
          options.flatMap((second, n) =>
            n === m
              ? []
              : second.flatMap(({ set }) =>
                  inSet(change.team, n, weights, set, true)
                )
          )
        )
      )
    )
  }
  /** One member in the set another wears, and that one in any other */
  const handOvers = (team: Team, weights: Weights) =>
    likeliest(
      team.flatMap((build, n) => {
        const set = setOf(build)
        if (!set) return []
        const bare = withBuild(
          team,
          n,
          build.map(() => NONE)
        )
        return own.flatMap(({ sets }, m) =>
          m === n || !sets.includes(set) || set === setOf(team[m])
            ? []
            : inSet(bare, m, weights, set).flatMap((taken) => [
                ...inTwos(taken.team, n, weights),
                ...[undefined, ...own[n].sets]
                  .filter((other) => other !== set)
                  .flatMap((other) => inSet(taken.team, n, weights, other)),
              ])
        )
      })
    )

  /** Another main stat in one slot of a member, or the piece beside its set in another slot */
  const pieceChanges = (team: Team, weights: Weights) => {
    const changes: TeamChange[] = []
    for (const [m, build] of team.entries()) {
      const set = setOf(build)
      const price = weights[m].prices.length > 1 ? PIECE_PRICE : 0
      const pick = (slot: number, fits: (i: number) => boolean) =>
        bestIn(weights[m], m, slot, price, fits)
      const beside = build.findIndex((i) => pieces[i].setKey !== set)
      for (const slot of slots) {
        const worn = pieces[build[slot]]
        const inside = !!set && worn.setKey === set
        const mains =
          slot < MAIN_STAT_SLOTS
            ? []
            : new Set(own[m].slots[slot].map((i) => pieces[i].mainStatKey))
        for (const main of mains) {
          if (main === worn.mainStatKey) continue
          const next = trade(
            team,
            m,
            slot,
            pick(
              slot,
              (i) =>
                pieces[i].mainStatKey === main &&
                (!inside || pieces[i].setKey === set)
            )
          )
          if (next) changes.push({ team: next, held: [[m, slot]] })
        }
        if (!inside || beside < 0) continue
        const half = trade(
          team,
          m,
          beside,
          pick(beside, (i) => pieces[i].setKey === set)
        )
        const next =
          half &&
          trade(
            half,
            m,
            slot,
            pick(slot, (i) => pieces[i].setKey !== set)
          )
        if (next)
          changes.push({
            team: next,
            held: [
              [m, slot],
              [m, beside],
            ],
          })
      }
    }
    return changes.filter(({ team }) =>
      team.every((build, m) => inRules(m, build))
    )
  }
  return { setsOf, setChanges, pairChanges, handOvers, pieceChanges }
}
