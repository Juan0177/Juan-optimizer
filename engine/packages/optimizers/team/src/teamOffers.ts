import { notEmpty } from '@genshin-optimizer/common/util'
import type { LookSearch } from './lookSearch'
import type { PieceRanks } from './pieceRanks'
import type { SearchProblem } from './searchProblem'
import type { SetPlan } from './setPlans'
import { NO_SETS, setPlans } from './setPlans'
import type { Bidder, Offer } from './teamDeals'
import type { Found, Look, Looks } from './teamLooks'
import { spareOf } from './teamLooks'
import type { Stand } from './teamStand'
import { MISS_PRICE } from './teamStand'
import type { TeamWeapons } from './teamWeapons'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'
import type { Arms, WholeTeam } from './wholeTeam'

/** Pairs of sets looked at closely: the likeliest */
const TWO_TWOS = 12
/** How many weapons with sets a member's offers are made of */
const OPTIONS = 14
/** Weapons that are told with every choice of sets: the best with those worn */
const PAIRED = 24
/** How much less than the team as it is a weapon with sets may do for its build to be made better */
const WORTHWHILE = 0.02
/** Offers this close are as good as each other */
const NEAR = 0.003
/** What other sets are told at, too, where they leave less of the requirements to the pieces: these shares of their prices */
const LOWER = [0.5, 0]
/** ... and where they leave more: so many times the prices and so much more, then the highest */
const HIGHER = [
  [2, 0.1],
  [5, 0.5],
] as const
const HIGHEST_PRICE = 5

const LOW = Number.NEGATIVE_INFINITY

/** A weapon and sets for a member */
export interface Choice {
  kind: number
  plan: SetPlan
}
/** ... with the best pieces found for them, and what that does to the team */
export interface Option extends Choice {
  m: number
  arms: Arms
  look: Look
  /**
   * The build found, the stats of its pieces, and how far each requirement of the team is from met,
   * in shares of what it asks as the team stands
   */
  found: Found
  stats: Float64Array
  spares: readonly number[]
  damage: number
  /** The team's damage with it, less what it costs the teammates to meet their requirements */
  worth: number
}
/** What a member could change on its own, the best first */
export interface Options {
  worn: Choice
  /** The best pieces for what it has (none: too few) */
  home: Option | undefined
  /** Other sets with its weapon, other weapons with its sets, and the likeliest of both */
  plans: readonly Option[]
  kinds: readonly Option[]
  pairs: readonly Option[]
}

export const isSamePlan = (x: SetPlan, y: SetPlan) =>
  x.n === y.n &&
  ((x.a === y.a && x.b === y.b) || (x.n === 2 && x.a === y.b && x.b === y.a))
const isSameChoice = (x: Choice, y: Choice) =>
  x.kind === y.kind && isSamePlan(x.plan, y.plan)
const byWorth = (x: { worth: number }, y: { worth: number }) =>
  y.worth - x.worth

/** A member's best options: of all, or only those that keep its weapon, or its sets too */
export const bestOptions = (
  { home, kinds, pairs, plans }: Options,
  keeps?: 'weapon' | 'all'
) =>
  [
    home,
    ...(keeps === 'all' ? [] : plans),
    ...(keeps ? [] : [...kinds, ...pairs]),
  ]
    .filter(notEmpty)
    .sort(byWorth)
    .slice(0, OPTIONS)

/**
 * The likeliest weapons with sets for a member, by what each of the two does alone; `given`: the
 * weapon or the sets it is to have
 */
export const likeliestChoices = (
  {
    home,
    kinds,
    plans,
    worn,
  }: Pick<Options, 'home' | 'kinds' | 'plans' | 'worn'>,
  given: Partial<Choice> = {}
): Choice[] => {
  const worth = home?.worth ?? Number.NEGATIVE_INFINITY
  const held =
    given.kind === undefined
      ? [{ kind: worn.kind, worth }, ...kinds]
      : [{ kind: given.kind, worth: 0 }]
  const sets = given.plan
    ? [{ plan: given.plan, worth: 0 }]
    : [{ plan: worn.plan, worth }, ...plans]
  return held
    .flatMap((w) =>
      sets.map((p) => ({
        kind: w.kind,
        plan: p.plan,
        worth: w.worth + p.worth,
      }))
    )
    .sort(byWorth)
}

/** Weapons for the sets a member has now, and sets for its weapon, looked at again as the team changes */
const BESIDE = 5
/** What a member may change to from what it has now: other weapons, other sets, and the likeliest of all */
export const choicesFrom = (options: Options, held: Choice): Choice[] => {
  const choices = [held]
  for (const [list, most] of [
    [likeliestChoices(options, { plan: held.plan }), 1 + BESIDE],
    [likeliestChoices(options, { kind: held.kind }), 1 + 2 * BESIDE],
    [likeliestChoices(options), OPTIONS],
  ] as const)
    for (const next of list) {
      if (choices.length >= most) break
      if (!choices.some((choice) => isSameChoice(choice, next)))
        choices.push(next)
    }
  return choices
}

/** What each member could hold and wear beside the team as it stands */
export function createTeamOffers(
  { armsOf }: WholeTeam,
  weapons: TeamWeapons,
  wearers: readonly Wearer[],
  { likeliestOf, replan }: PieceRanks,
  { createLook, tryRows, valuesWith, weigh }: Looks,
  { lookClosely, refineLook, searchLook }: LookSearch
) {
  /** The sets worth a look for a member (a team's set too that a teammate wears now) */
  const plansOf = ({ arms, homes }: Stand, m: number) => {
    const { others, wearer } = homes[m]
    if (wearer.plans) return wearer.plans
    const bare = others.slice()
    for (const { setColumns } of wearers)
      for (const column of setColumns) bare[column] = 0
    const kind = arms.kinds[m]
    const { allowed, average, setKeys, slotsWith } = wearer
    wearer.plans = setPlans({
      setKeys,
      slotsWith,
      counts: () => true,
      valuesOf: (plan) =>
        [others, bare].flatMap((beside) => [
          ...valuesWith(
            wearer,
            createLook(wearer, beside, { kind, arms, plan }, 1),
            average
          ),
        ]),
      allowed: allowed as SearchProblem['allowed'],
    })
    return wearer.plans
  }

  /** What a member could do with a weapon and sets, wearing the best pieces for them */
  const optionAt = (
    stand: Stand,
    m: number,
    { kind, plan }: Choice
  ): Option | undefined => {
    const { arms: armsNow, damage, homes, plans, reliefOf, team } = stand
    const { isDressed, others, plan: worn, start, wearer } = homes[m]
    const arms =
      kind === armsNow.kinds[m]
        ? armsNow
        : armsOf(armsNow.kinds.map((k, n) => (n === m ? kind : k)))
    if (!arms) return undefined
    const scale = arms.scale / armsNow.scale
    const look = createLook(wearer, others, { kind, arms, plan }, scale)
    // (the build it wears is one of them, whatever the slopes make of it)
    if (
      isDressed &&
      !plans?.[m] &&
      isSameChoice({ kind, plan }, { kind: armsNow.kinds[m], plan: worn })
    ) {
      const rows = team[m].map((i) => wearer.rowOf.get(i)!)
      look.found = tryRows(wearer, look, rows, undefined)
    }
    if (!lookClosely(wearer, look, start) || !look.found) return undefined
    const optionOf = (found: Found): Option => {
      const stats = statsOfRows(wearer, found.rows)
      const values = valuesWith(wearer, look, stats)
      const damageThen = values[0] * scale
      // (in shares of what each asks now: other pieces add to it the same then)
      const spares = arms.needs.map((need, r) =>
        spareOf({ ...need, scale: (armsNow.needs[r] ?? need).scale }, values)
      )
      look.relief = reliefOf(spares, m)
      return {
        m,
        kind,
        plan,
        arms,
        look,
        found,
        stats,
        spares,
        damage: damageThen,
        worth: damageThen + look.relief - MISS_PRICE * damage * found.miss,
      }
    }
    const option = optionOf(look.found)
    const least = (damage * (1 - WORTHWHILE) - look.relief) / scale
    return refineLook(wearer, look, least) ? optionOf(look.found) : option
  }

  /**
   * What an option's weapon would do in other sets, without a look at each: their bonuses at its best
   * stats, and the pieces there are for them by its slopes, at the prices of its requirements that
   * bound it tightest
   */
  const foretell = (
    { damage }: Stand,
    { look, m, plan: worn, stats }: Option,
    plans: readonly SetPlan[]
  ) => {
    const wearer = wearers[m]
    const { fixed, floor, needGains, needs, prices, relief, scale, spare } =
      look
    const wear = ({ a, b, n }: SetPlan) => {
      for (const column of wearer.setColumns) fixed[column] = 0
      if (a >= 0) fixed[wearer.setColumns[a]] = n
      if (b >= 0) fixed[wearer.setColumns[b]] = 2
    }
    const now = valuesWith(wearer, look, stats).slice()
    const told = plans.map((plan) => {
      wear(plan)
      const values = valuesWith(wearer, look, stats)
      return {
        plan,
        times: values[0] / now[0],
        more: needs.map(({ at, scale }) => (values[at] - now[at]) / scale),
        /** The lowest its best build is worth at the prices tried, in log damage */
        least: Number.POSITIVE_INFINITY,
        miss: 0,
      }
    })
    wear(worn)
    /** Tells plans at some prices: those whose best pieces there fall short of a requirement */
    const tellAt = (at: readonly number[], some: typeof told) => {
      weigh(wearer, look, at, undefined)
      return some.filter((one) => {
        replan(wearer, one.plan)
        const best = likeliestOf(one.plan)
        if (!best) {
          one.least = LOW
          return false
        }
        let { worth } = best
        let paid = 0
        let miss = 0
        for (const [c, price] of at.entries()) {
          let has = spare[c] + one.more[c]
          for (const r of best.rows) has += needGains[c][r]
          worth += price * one.more[c]
          paid += price * has
          miss += Math.max(0, -has)
        }
        // (out of reach at the highest price: what the pieces come to all the same)
        if (miss && at === highest) {
          one.least = worth - paid
          one.miss = miss
        } else one.least = Math.min(one.least, worth)
        return miss > 0
      })
    }
    const highest = prices.map(() => HIGHEST_PRICE)
    const short = tellAt(prices, told)
    const isShort = new Set(short)
    if (prices.some((price) => price > 0))
      for (const share of LOWER)
        tellAt(
          prices.map((price) => price * share),
          told.filter((one) => !isShort.has(one))
        )
    let left = short
    for (const [times, more] of HIGHER)
      left = left.length
        ? tellAt(
            prices.map((price) => price * times + more),
            left
          )
        : left
    if (left.length) tellAt(highest, left)
    return told.map(({ least, miss, plan, times }) => ({
      plan,
      worth:
        (floor + Math.exp(least)) * times * scale +
        relief -
        MISS_PRICE * damage * miss,
    }))
  }

  /** The likeliest weapons with sets other than those it has: some by what each of the two does alone, some foretold */
  const pairsOf = (stand: Stand, options: Omit<Options, 'pairs'>) => {
    const { kinds, plans, worn } = options
    const cheaply = ({ found, worth }: Option) =>
      worth + (MISS_PRICE - 1) * stand.damage * found.miss
    const alone = likeliestChoices(options).filter(
      ({ kind, plan }) => kind !== worn.kind && !isSamePlan(plan, worn.plan)
    )
    const sets = plans.map(({ plan }) => plan)
    // (one that misses a requirement as it is may do with other sets)
    const likely = [...kinds]
      .sort((x, y) => cheaply(y) - cheaply(x))
      .slice(0, PAIRED)
    const told = likely
      .flatMap((option) =>
        foretell(stand, option, sets).map((one) => ({
          ...one,
          kind: option.kind,
        }))
      )
      .sort(byWorth)
    const pairs: Choice[] = []
    for (let i = 0; pairs.length < OPTIONS && i < told.length; i++)
      for (const next of [told[2 * i], told[2 * i + 1], alone[i]])
        if (next && !pairs.some((pair) => isSameChoice(pair, next)))
          pairs.push(next)
    return pairs
  }

  /**
   * What each weapon does with the sets worn, each choice of sets with the weapon held, and both;
   * `onWeapon`: called before each weapon, the most of the work (1-based, of how many)
   */
  const optionsOf = (
    stand: Stand,
    m: number,
    onWeapon?: (weapon: number, weapons: number) => void
  ): Options => {
    const worn = { kind: stand.arms.kinds[m], plan: stand.homes[m].plan }
    const at = (choice: Choice) => optionAt(stand, m, choice) ?? []
    const home = optionAt(stand, m, worn)
    const others = plansOf(stand, m).filter(
      (plan) => !isSamePlan(plan, worn.plan)
    )
    const singles = others
      .filter(({ b }) => b < 0)
      .flatMap((plan) => at({ ...worn, plan }))
    /** By a set's place, what two pieces of it do alone */
    const alone = new Map(
      [...singles, ...(home ? [home] : [])].flatMap((option) =>
        option.plan.n < 4 && option.plan.b < 0
          ? [[option.plan.a, option] as const]
          : []
      )
    )
    // (set rules may leave no set alone: then from what it wears, or the best there is)
    const plain = alone.get(NO_SETS.a) ?? home ?? [...singles].sort(byWorth)[0]
    /** The pairs of sets told from each option: the one of the two that is worth more alone */
    const beside = new Map<Option, SetPlan[]>()
    for (const plan of others) {
      if (plan.b < 0) continue
      const [first = plain] = [plan.a, plan.b]
        .flatMap((set) => alone.get(set) ?? [])
        .sort(byWorth)
      if (first) beside.set(first, [...(beside.get(first) ?? []), plan])
    }
    const twoTwos = [...beside]
      .flatMap(([option, plans]) => foretell(stand, option, plans))
      .sort(byWorth)
      .slice(0, TWO_TWOS)
      .flatMap(({ plan }) => at({ ...worn, plan }))
    const plans = [...singles, ...twoTwos].sort(byWorth)
    const kinds = weapons.choices[m]
      .filter((kind) => kind !== worn.kind)
      .flatMap((kind, i, { length }) => {
        onWeapon?.(i + 1, length)
        return at({ ...worn, kind })
      })
      .sort(byWorth)
    const pairs = pairsOf(stand, { worn, home, plans, kinds }).flatMap(at)
    return { worn, home, plans, kinds, pairs }
  }

  /**
   * A member's offers out of some weapons and sets: the best, with any pieces and weapons left out.
   * `isFree`: what it wears now is one too.
   */
  const bidderOf = (
    { arms, damage, homes, plans, team }: Stand,
    m: number,
    options: readonly Option[],
    isFree: boolean
  ): Bidder => {
    const { isDressed, miss, wearer } = homes[m]
    const { rowOf, rows } = wearer
    const boundOf = ({ look }: Option) => look.bound * look.scale + look.relief
    const looks = [...options].sort((x, y) => boundOf(y) - boundOf(x))
    const worn: Offer | undefined =
      isDressed && isFree && !plans?.[m]
        ? { kind: arms.kinds[m], build: team[m], worth: damage, miss }
        : undefined
    const without = new Uint8Array(rows.length)
    const known = new Map<string, Offer | undefined>()
    const find = (
      left: readonly number[],
      leftKinds: readonly number[]
    ): Offer | undefined => {
      let best =
        worn &&
        !leftKinds.includes(worn.kind) &&
        !worn.build.some((i) => left.includes(i))
          ? worn
          : undefined
      const out = left.flatMap((i) => rowOf.get(i) ?? [])
      for (const r of out) without[r] = 1
      for (const option of looks) {
        const { kind, look } = option
        if (leftKinds.includes(kind)) continue
        const isMet = best && !best.miss
        if (isMet && boundOf(option) * (1 + NEAR) < best!.worth) break
        const found = searchLook(
          wearer,
          look,
          out.length ? without : undefined,
          isMet
            ? {
                rows: [],
                damage: (best!.worth - look.relief) / look.scale,
                miss: 0,
              }
            : undefined
        )
        if (!found?.rows.length) continue
        const worth = found.damage * look.scale + look.relief
        if (
          best &&
          (found.miss > best.miss + 1e-12 ||
            (found.miss >= best.miss - 1e-12 && worth <= best.worth))
        )
          continue
        const build = found.rows.map((r) => rows[r])
        best = { kind, build, worth, miss: found.miss }
      }
      for (const r of out) without[r] = 0
      return best
    }
    return {
      damageNow: damage,
      bestWithout: (left, leftKinds) => {
        const key = `${left.join()}|${leftKinds.join()}`
        if (!known.has(key)) known.set(key, find(left, leftKinds))
        return known.get(key)
      },
    }
  }
  return { bidderOf, optionAt, optionsOf }
}
export type TeamOffers = ReturnType<typeof createTeamOffers>
