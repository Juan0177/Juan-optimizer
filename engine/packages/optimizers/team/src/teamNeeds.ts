import type { FoundTeam, WholeTeam } from './wholeTeam'
import { NONE } from './wholeTeam'

/** Deals gone on with from each piece handed out to the next: those that miss the least */
const DEALS = 1500
/** Whole deals scored with the team's own formula, and those of them gone on with */
const SCORED = 60
/** A requirement counts as met this close to it (a share of what it asks for) */
const CLOSE = 1e-9
/** Pieces of a set that give its first bonus */
const PAIR = 2

/** The pieces handed out so far, and what they give each requirement (in shares of it) */
interface Deal {
  gives: readonly number[]
  /** The pieces of each `TakerSet` so far */
  counts: readonly number[]
  piece: number
  before?: Deal
  short: number
}

interface TakerSet {
  set: string
  /** What two pieces add to each requirement */
  bonus: readonly number[]
  /** Pieces of it the member has to keep */
  least: number
}

/**
 * Hands the pieces out by the team's requirements alone, for a team that misses one of them: the
 * search weighs them against the damage one trade at a time, and can end where only several at once
 * would do. With the weapons of `from`; none: no such deal was found.
 */
export function meetNeeds(
  {
    keepsRules,
    needsBy,
    own,
    pieces,
    scoreOf,
    weigh,
  }: Pick<
    WholeTeam,
    'keepsRules' | 'needsBy' | 'own' | 'pieces' | 'scoreOf' | 'weigh'
  >,
  from: Pick<FoundTeam, 'team' | 'arms'>
): FoundTeam | undefined {
  const { arms, team } = from
  const needs = needsBy(from)
  /** The requirements the pieces have to do something for */
  const asked = [...needs.short.keys()].filter((d) => needs.short[d] > 0)
  const short = asked.map((d) => needs.short[d])
  const nothing = asked.map(() => 0)
  let weighed: ReturnType<typeof weigh> | undefined
  const added = (a: readonly number[], b: readonly number[]) =>
    a.map((x, d) => x + b[d])
  const sumOf = (a: readonly number[]) => a.reduce((sum, x) => sum + x, 0)
  const keeps = (m: number, build: readonly number[]) =>
    keepsRules(
      m,
      build.map((i) => pieces[i])
    )

  /** The members whose pieces count for a requirement, and the sets that count or have to stay */
  const takers = [...needs.members.entries()].flatMap(([m, member]) => {
    const gives = new Map(
      [...member.gives].map(([i, give]) => [i, asked.map((d) => give[d])])
    )
    if (![...gives.values()].some((give) => give.some((x) => x > 0))) return []
    const sets = new Map<string, TakerSet>()
    for (const [set, bonus] of member.pairs)
      sets.set(set, { set, bonus: asked.map((d) => bonus[d]), least: 0 })
    // (who has set rules keeps the set bonuses it has)
    if (own[m].ruled)
      for (const { setKey: set } of team[m].map((i) => pieces[i])) {
        const worn = team[m].filter((i) => pieces[i].setKey === set).length
        const least = worn - (worn % PAIR)
        if (least)
          sets.set(set, { bonus: nothing, ...sets.get(set), set, least })
      }
    return [{ m, gives, sets: [...sets.values()] }]
  })
  if (!takers.length) return undefined
  const firstSet = takers.map((_, t) =>
    takers.slice(0, t).reduce((n, { sets }) => n + sets.length, 0)
  )
  const giveOf = (t: number, i: number) => takers[t].gives.get(i) ?? nothing

  /** The pieces of a slot each may be handed: as many of the best as there are members to want them */
  const listOf = (t: number, slot: number) => {
    const { m, sets } = takers[t]
    const all = own[m].slots[slot]
    const list = new Set<number>()
    const addBest = (from: readonly number[], worth: (i: number) => number) =>
      from
        .map((i) => ({ i, worth: worth(i) }))
        .sort((a, b) => b.worth - a.worth)
        .slice(0, takers.length)
        .forEach(({ i }) => list.add(i))
    for (const pool of [
      all,
      ...sets.map(({ set }) => all.filter((i) => pieces[i].setKey === set)),
    ]) {
      addBest(pool, (i) => sumOf(giveOf(t, i)))
      for (const d of nothing.keys())
        if (pool.some((i) => giveOf(t, i)[d] > 0))
          addBest(pool, (i) => giveOf(t, i)[d])
    }
    return [...list]
  }
  const slots = team[0].length
  const turns = team[0].flatMap((_, slot) =>
    takers.map((_, t) => ({ t, slot, list: listOf(t, slot) }))
  )
  /** The most the pieces of the turns after each one can still give */
  const left = turns.map(() => nothing)
  for (let turn = turns.length - 1; turn > 0; turn--) {
    const { list, t } = turns[turn]
    left[turn - 1] = left[turn].map(
      (x, d) => x + Math.max(0, ...list.map((i) => giveOf(t, i)[d]))
    )
  }
  /** What the sets begun can still add, with this many slots left to each (none: too few to keep one) */
  const setsLeft = (counts: readonly number[], turn: number) => {
    let more: readonly number[] = nothing
    for (const [t, { sets }] of takers.entries()) {
      const free = slots - turns[turn].slot - (t <= turns[turn].t ? 1 : 0)
      let owed = 0
      for (const [n, { bonus, least }] of sets.entries()) {
        const count = counts[firstSet[t] + n]
        owed += Math.max(0, least - count)
        if (count < PAIR && PAIR - count <= free) more = added(more, bonus)
      }
      if (owed > free) return undefined
    }
    return more
  }

  let deals: Deal[] = [
    {
      gives: nothing,
      counts: takers.flatMap(({ sets }) => sets.map(() => 0)),
      piece: NONE,
      short: 0,
    },
  ]
  for (const [turn, { list, t }] of turns.entries()) {
    const next = new Map<string, Deal>()
    for (const deal of deals) {
      const used: number[] = []
      for (let n = 0, was: Deal | undefined = deal; n < t; n++) {
        used.push(was!.piece)
        was = was!.before
      }
      for (const i of list) {
        if (used.includes(i)) continue
        let gives = added(deal.gives, giveOf(t, i))
        let { counts } = deal
        for (const [n, { bonus, set }] of takers[t].sets.entries()) {
          if (pieces[i].setKey !== set) continue
          const at = firstSet[t] + n
          counts = counts.map((x, j) => (j === at ? x + 1 : x))
          if (counts[at] === PAIR) gives = added(gives, bonus)
        }
        const more = setsLeft(counts, turn)
        if (!more) continue
        // (what is over helps nobody)
        gives = gives.map((x, d) => Math.min(x, short[d]))
        let missing = 0
        for (const [d, x] of gives.entries())
          missing += Math.max(0, short[d] - x - left[turn][d] - more[d])
        const now = t < takers.length - 1 ? [...used, i].sort() : ''
        next.set(`${gives.map((x) => x.toFixed(5))}#${counts}#${now}`, {
          gives,
          counts,
          piece: i,
          before: deal,
          // (then the one with the least left to do)
          short: missing * 1000 + sumOf(short) - sumOf(gives),
        })
      }
    }
    deals = [...next.values()].sort((a, b) => a.short - b.short).slice(0, DEALS)
  }

  let best: FoundTeam | undefined
  for (const deal of deals.slice(0, SCORED)) {
    const dealt = team.map((build) => [...build])
    const taken = team[0].map(() => new Set<number>())
    let was: Deal | undefined = deal
    for (let turn = turns.length - 1; turn >= 0; turn--) {
      const { slot, t } = turns[turn]
      dealt[takers[t].m][slot] = was!.piece
      taken[slot].add(was!.piece)
      was = was!.before
    }
    if (takers.some(({ m }) => !keeps(m, dealt[m]))) continue
    if (!fillRest(dealt, taken)) continue
    const found = scoreOf(dealt, arms)
    if (found.miss <= CLOSE && !(best && best.value >= found.value))
      best = found
  }
  return best

  /** Gives who wore a piece now handed out the best one left, of the same set where there is one */
  function fillRest(dealt: number[][], taken: readonly Set<number>[]) {
    const isTaker = new Set(takers.map(({ m }) => m))
    const others = [...dealt.keys()].filter((m) => !isTaker.has(m))
    const lost = others.flatMap((m) =>
      dealt[m].flatMap((i, slot) => {
        if (i !== NONE && !taken[slot].has(i)) {
          taken[slot].add(i)
          return []
        }
        return [{ m, slot, set: pieces[i]?.setKey }]
      })
    )
    for (const { m, set, slot } of lost) {
      const { damage } = (weighed ??= weigh(from))[m]
      let pick = NONE
      for (const i of own[m].slots[slot]) {
        if (taken[slot].has(i)) continue
        const isBetter =
          pick === NONE ||
          (Number(pieces[i].setKey === set) -
            Number(pieces[pick].setKey === set) || damage[i] - damage[pick]) > 0
        if (isBetter) pick = i
      }
      if (pick === NONE) return false
      dealt[m][slot] = pick
      taken[slot].add(pick)
    }
    return others.every((m) => keeps(m, dealt[m]))
  }
}
