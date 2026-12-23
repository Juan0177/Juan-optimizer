import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, TeamOpt } from '@genshin-optimizer/gi/db'
import { kqmFormulaIR, kqmProblem } from '@genshin-optimizer/gi/solver'
import { teamOptArtValues } from './evaluate'
import type { Scored } from './searchProblem'
import { better, missOf } from './searchProblem'
import { wearableSets } from './setRules'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { teamOptPool } from './teamState'

/** No piece in a slot */
export const NONE = -1
const SLOTS = allArtifactSlotKeys.length
/** A stat's slope is taken over this share of the most a piece gives */
const STEP = 0.3
/** Pieces tried in a slot at each price of the requirements: the best of any set, and of those worn */
const WIDTH = 5
/** Prices of the requirements: the share of the damage worth giving up for all of a minimum */
const PRICES = [0, 0.3, 1, 3]
/** What a requirement still missed costs each time a climb goes round, then it is met at any cost */
const ROUND_PRICES = [1, 2, 4, 10]
const MAX_ROUNDS = 10

/** Per member optimized, the piece in each slot (its place in `pieces`, or `NONE`) */
export type Team = readonly (readonly number[])[]
export type FoundTeam = Scored & { team: Team }

/** A score with what it misses counted at `price` */
export const pricedAt = ({ value, miss }: Scored, price: number) =>
  miss > 0 ? value * Math.exp(-price * miss) : value

interface TwoPieceBonus {
  set: string
  damage: number
  need: number
}
/** What a member's pieces are worth to the team, by the slopes of its damage at some team */
interface MemberWeights {
  team: Team
  /** The prices its pieces are weighed at: only 0 when they move no requirement */
  prices: readonly number[]
  damage: Float64Array
  /** What each adds to the requirements */
  need: Float64Array
  /** By the sets worn: in each slot, the pieces worth a try */
  likely: Map<string, readonly (readonly number[])[]>
  bonuses?: readonly TwoPieceBonus[]
}
export type Weights = readonly MemberWeights[]

/**
 * The team's damage as one function of every optimized member's artifacts, the weapons and the play
 * as they are in `s`: any choice of pieces for all of them takes about a microsecond to score.
 */
export function createWholeTeam(
  {
    allArts,
    fixedArtsIn,
    formulasIn,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    teamLocations,
    weaponsIn,
  }: TeamSetup,
  s: TeamState,
  teamOpt: TeamOpt
) {
  const whole = formulasIn(weaponsIn(s))?.whole()
  if (!whole) return undefined
  const { columns, columnOf, valuesAt } = kqmProblem({
    graph: kqmFormulaIR(whole.formulas),
    nTerms: whole.formulas.length,
    mins: [],
    scales: [],
  })
  const width = columns.length
  const statsOn = (characterKey: CharacterKey, art: ICachedArtifact) => {
    const at: number[] = []
    const values: number[] = []
    for (const [stat, value] of Object.entries(
      teamOptArtValues(art, mainStatAssumptionLevel)
    )) {
      const k = columnOf(`${characterKey}|${stat}`)
      if (k < 0) continue
      at.push(k)
      values.push(value)
    }
    return { at, values }
  }
  // (the kept members' pieces: a part of the stats no choice changes)
  const fixed = new Float64Array(width)
  const kept = new Set<string>()
  const worn = fixedArtsIn(s)
  for (const member of members)
    if (!order.includes(member))
      for (const art of worn[member.characterKey] ?? []) {
        kept.add(art.id)
        const { at, values } = statsOn(member.characterKey, art)
        for (const [j, k] of at.entries()) fixed[k] += values[j]
      }

  const pieces: ICachedArtifact[] = []
  const place = new Map<string, number>()
  const own = order.map((member) => {
    const { characterKey } = member
    const config = optConfigs[characterKey]
    const pool = config
      ? teamOptPool(allArts, member, config, teamOpt, teamLocations, kept)
      : []
    for (const art of pool)
      if (!place.has(art.id)) {
        place.set(art.id, pieces.length)
        pieces.push(art)
      }
    const gives = new Map(
      pool.map((art) => [place.get(art.id)!, statsOn(characterKey, art)])
    )
    // (a set's count is no stat to take a slope of)
    const setColumns = new Map(
      [...new Set(pool.map((art) => art.setKey))]
        .map(
          (set) => [set as string, columnOf(`${characterKey}|${set}`)] as const
        )
        .filter(([, k]) => k >= 0)
    )
    const counts = new Set(setColumns.values())
    const steps = new Map<number, number>()
    for (const { at, values } of gives.values())
      for (const [j, k] of at.entries())
        if (!counts.has(k))
          steps.set(k, Math.max(steps.get(k) ?? 0, Math.abs(values[j]) * STEP))
    return {
      characterKey,
      slots: allArtifactSlotKeys.map((slotKey) =>
        pool
          .filter((art) => art.slotKey === slotKey)
          .map((art) => place.get(art.id)!)
      ),
      gives,
      setColumns,
      steps: [...steps],
      /** The sets it can wear four of */
      sets: config ? wearableSets(pool, config.artSetExclusion) : [],
      ruled: Object.values(config?.artSetExclusion ?? {}).some(
        (rule) => rule?.length
      ),
    }
  })
  const mayWear = (m: number, i: number) => own[m].gives.has(i)
  const inRules = (m: number, build: readonly number[]) =>
    !own[m].ruled ||
    keepsSetRules(
      own[m].characterKey,
      build.flatMap((i) => (i >= 0 ? pieces[i] : []))
    )

  const stats = new Float64Array(width)
  const put = (m: number, i: number, times = 1) => {
    if (i < 0) return
    const { at, values } = own[m].gives.get(i)!
    for (let j = 0; j < at.length; j++) stats[at[j]] += times * values[j]
  }
  const wear = (team: Team) => {
    stats.set(fixed)
    for (let m = 0; m < team.length; m++) for (const i of team[m]) put(m, i)
  }
  /** The team in `s` (a piece a member may not use: none) */
  const from: Team = own.map(({ characterKey }, m) =>
    allArtifactSlotKeys.map((slotKey) => {
      const id = s.builds[characterKey]?.[slotKey]
      const i = id ? place.get(id) : undefined
      return i !== undefined && mayWear(m, i) ? i : NONE
    })
  )
  // The requirements that count: the optimized members', and those of the others this team meets
  wear(from)
  const first = valuesAt(stats)
  const needs = whole.mins.flatMap((min, c) =>
    first[c + 1] >= min || own.some((m) => m.characterKey === whole.owners[c])
      ? [{ c: c + 1, min, scale: Math.max(Math.abs(min), 1) }]
      : []
  )
  const scored = (): Scored => {
    const values = valuesAt(stats)
    let miss = 0
    for (const { c, min } of needs) miss += missOf(values[c], min)
    return { value: values[0], miss }
  }
  const scoreOf = (team: Team): FoundTeam => {
    wear(team)
    return { team, ...scored() }
  }
  /** What the values `there` add to the requirements over `here` */
  const moreNeed = (there: ArrayLike<number>, here: ArrayLike<number>) => {
    let need = 0
    for (const { c, scale } of needs) need += (there[c] - here[c]) / scale
    return need
  }

  /** The pieces' weights at `team`; those `known` hold for a member with the same build there */
  const weigh = (team: Team, known?: Weights): Weights => {
    wear(team)
    let here: Float64Array | undefined
    return own.map(({ gives, steps }, m) => {
      if (known && known[m].team[m] === team[m]) return known[m]
      here ??= Float64Array.from(valuesAt(stats))
      const slopes = new Map<number, readonly [number, number]>()
      let priced = false
      for (const [k, step] of steps) {
        const at = stats[k]
        stats[k] = at + step
        const there = valuesAt(stats)
        stats[k] = at
        const need = moreNeed(there, here)
        slopes.set(k, [(there[0] / here[0] - 1) / step, need / step])
        if (need) priced = true
      }
      const damage = new Float64Array(pieces.length)
      const need = new Float64Array(pieces.length)
      for (const [i, { at, values }] of gives)
        for (let j = 0; j < at.length; j++) {
          const slope = slopes.get(at[j])
          if (!slope) continue
          damage[i] += slope[0] * values[j]
          need[i] += slope[1] * values[j]
        }
      return {
        team,
        prices: priced ? PRICES : [0],
        damage,
        need,
        likely: new Map(),
      }
    })
  }
  /** What two pieces of each set give `m` beside their stats, where `weights` were taken */
  const twoPieceBonuses = (m: number, weights: MemberWeights) => {
    if (weights.bonuses) return weights.bonuses
    const { setColumns, slots } = own[m]
    wear(weights.team)
    for (const k of setColumns.values()) stats[k] = 0
    const here = Float64Array.from(valuesAt(stats))
    weights.bonuses = [...setColumns]
      .filter(
        ([set]) =>
          slots.filter((slot) => slot.some((i) => pieces[i].setKey === set))
            .length >= 2
      )
      .map(([set, k]) => {
        stats[k] = 2
        const there = valuesAt(stats)
        stats[k] = 0
        return {
          set,
          damage: there[0] / here[0] - 1,
          need: moreNeed(there, here),
        }
      })
    return weights.bonuses
  }

  const top = new Int32Array(WIDTH)
  const topWorth = new Float64Array(WIDTH)
  /** Adds the pieces of a slot worth most at `price`, of `sets` or of any, to `into` */
  const addBest = (
    slot: readonly number[],
    { damage, need }: MemberWeights,
    price: number,
    sets: ReadonlySet<string> | undefined,
    into: Set<number>
  ) => {
    let n = 0
    for (const i of slot) {
      const worth = damage[i] + price * need[i]
      if (n === WIDTH && !(worth > topWorth[n - 1])) continue
      if (sets && !sets.has(pieces[i].setKey)) continue
      let p = n < WIDTH ? n++ : n - 1
      for (; p > 0 && topWorth[p - 1] < worth; p--) {
        topWorth[p] = topWorth[p - 1]
        top[p] = top[p - 1]
      }
      topWorth[p] = worth
      top[p] = i
    }
    for (let p = 0; p < n; p++) into.add(top[p])
  }
  /** In each slot of `m`, the pieces worth a try: the best of any set, and of the sets `build` has */
  const likelyFor = (
    m: number,
    build: readonly number[],
    weights: MemberWeights
  ) => {
    const sets = new Set<string>()
    const once = new Set<string>()
    for (const i of build) {
      const { setKey } = pieces[i]
      if (once.has(setKey)) sets.add(setKey)
      once.add(setKey)
    }
    const key = [...sets].sort().join()
    let lists = weights.likely.get(key)
    if (!lists) {
      lists = own[m].slots.map((slot) => {
        const list = new Set<number>()
        for (const price of weights.prices) {
          if (sets.size) addBest(slot, weights, price, sets, list)
          addBest(slot, weights, price, undefined, list)
        }
        return [...list]
      })
      weights.likely.set(key, lists)
    }
    return lists
  }

  const swapped = (build: readonly number[], slot: number, i: number) =>
    build.map((was, at) => (at === slot ? i : was))
  /**
   * Gives each slot of each member in turn the piece the whole team gains most with, one a teammate
   * wears traded for its own, until none gains: the likely pieces by `known` weights, or without
   * them every piece. The slots `held` stay as they are the first time round.
   */
  const climb = (
    start: Team,
    known?: Weights,
    held: readonly (readonly [number, number])[] = []
  ): FoundTeam => {
    const weights = known && weigh(start, known)
    const lists = own.map(({ slots }, m) =>
      weights ? likelyFor(m, start[m], weights[m]) : slots
    )
    const team = start.map((build) => [...build])
    const wearer = new Map<number, number>()
    for (const [m, build] of team.entries())
      for (const i of build) wearer.set(i, m)
    const rest = new Float64Array(width)
    wear(team)
    let now = scored()
    const places = own.length * SLOTS
    let still = 0
    for (let turn = 0; turn < MAX_ROUNDS * places && still < places; turn++) {
      const price = ROUND_PRICES[Math.floor(turn / places)]
      const m = Math.floor(turn / SLOTS) % own.length
      const slot = turn % SLOTS
      still++
      if (turn < places && held.some(([n, at]) => n === m && at === slot))
        continue
      const worn = team[m][slot]
      put(m, worn, -1)
      rest.set(stats)
      let best = now
      let pick = worn
      for (const i of lists[m][slot]) {
        if (i === worn) continue
        const n = wearer.get(i)
        if (n !== undefined && !mayWear(n, worn)) continue
        stats.set(rest)
        put(m, i)
        if (n !== undefined) {
          put(n, i, -1)
          put(n, worn)
        }
        const tried = scored()
        if (
          (price && best.miss > 0
            ? pricedAt(tried, price) > pricedAt(best, price)
            : better(tried, best)) &&
          inRules(m, swapped(team[m], slot, i)) &&
          (n === undefined || inRules(n, swapped(team[n], slot, worn)))
        ) {
          best = tried
          pick = i
        }
      }
      if (pick !== worn) {
        const n = wearer.get(pick)
        wearer.delete(worn)
        if (n !== undefined) {
          team[n][slot] = worn
          wearer.set(worn, n)
        }
        team[m][slot] = pick
        wearer.set(pick, m)
        now = best
        still = 0
      } else if (price && now.miss > 0) still = 0
      wear(team)
    }
    return { team, ...now }
  }

  return {
    climb,
    from,
    inRules,
    mayWear,
    own,
    pieces,
    scoreOf,
    twoPieceBonuses,
    weigh,
  }
}

export type WholeTeam = NonNullable<ReturnType<typeof createWholeTeam>>
