import type { Easings, Gain } from './easings'
import { givenUp } from './easings'
import type { SetPlan } from './setPlans'
import type { Option, Options, TeamOffers } from './teamOffers'
import { isSamePlan } from './teamOffers'
import type { Stand } from './teamStand'
import { MISS_PRICE } from './teamStand'

/** A teammate's gain from pieces the others give up counts from this share of the damage on */
const RELEASED = 1e-4

/** Pieces known that could take the place of one: the best */
const OTHERS = 6

/** A weapon or sets for one member, by its place among all of them */
export interface Change {
  m: number
  /** The weapon, or else the sets */
  kind?: number
  plan?: SetPlan
  option: Option
}
/** What changes come to together: the damage, and how far requirements stay out of reach */
export interface Sum {
  value: number
  short: number
}
/** A piece that could take another's place, and what the team loses by it */
interface Other {
  piece: number
  loss: number
}
/** What a change does to the team's formula */
interface Part {
  m: number
  option: Option
  /** The weapon it gives (none: it keeps its own) */
  kind: number | undefined
  /** The stats it changes, and by how much */
  columns: Int32Array
  mores: Float64Array
  /** What its own formula makes of it beside the team's as it is: the damage, and the requirements */
  times: number
  beyond: Float64Array
  mins: Float64Array
}

/**
 * What changes of several members come to together, told from what each does alone: its weapon and
 * sets, and the pieces found for them, added up on the team's formula as it is
 */
export function createSums(
  stand: Stand,
  options: readonly Options[],
  { easingOf }: Easings,
  { bidderOf, optionAt }: Pick<TeamOffers, 'bidderOf' | 'optionAt'>
) {
  const { arms, damage, gainOf, homes, minsWith, needsOf, team } = stand
  const { needs } = arms
  /** The team's stats as it stands, its sets counted */
  const base = homes[0].look.fixed.slice()
  for (const [j, column] of homes[0].wearer.live.entries())
    base[column] += homes[0].start[j]
  const point = base.slice()

  const partOf = (
    option: Option,
    {
      isBare,
      isKind,
      isPlan,
    }: { isBare?: boolean; isKind?: boolean; isPlan?: boolean }
  ): Part => {
    const { arms: armsThen, m, plan, spares, stats } = option
    const { start, wearer } = homes[m]
    const { live, setColumns } = wearer
    const changes = new Map<number, number>()
    const add = (column: number, more: number) =>
      more && changes.set(column, (changes.get(column) ?? 0) + more)
    if (isKind)
      for (const [k, x] of armsThen.fixed.entries())
        add(k, x - (arms.fixed[k] ?? 0))
    if (isPlan)
      for (const [set, column] of setColumns.entries())
        add(
          column,
          (set === plan.a ? plan.n : set === plan.b ? 2 : 0) - base[column]
        )
    const valuesWith = () => {
      point.set(base)
      for (const [column, more] of changes) point[column] += more
      return arms.valuesAt(point)
    }
    // (without its pieces: what they add to it all the same, whatever they are)
    const bare = isBare ? valuesWith()[0] : 0
    if (!isBare)
      for (const [j, column] of live.entries()) add(column, stats[j] - start[j])
    const values = valuesWith()
    const then = needs.map((need, r) => armsThen.needs[r] ?? need)
    return {
      m,
      option,
      kind: isKind ? armsThen.kinds[m] : undefined,
      columns: Int32Array.from(changes.keys()),
      mores: Float64Array.from(changes.values()),
      times: values[0] > 0 ? option.damage / (isBare ? bare : values[0]) : 1,
      beyond: Float64Array.from(
        then,
        ({ min }, r) => spares[r] - (values[needs[r].at] - min) / needs[r].scale
      ),
      mins: Float64Array.from(then, ({ min }) => min),
    }
  }

  const changes: readonly Change[] = options.flatMap(({ kinds, plans }, m) => [
    ...plans.map((option) => ({ m, plan: option.plan, option })),
    ...kinds.map((option) => ({ m, kind: option.kind, option })),
  ])
  const parts = changes.map(({ kind, option }) =>
    partOf(option, kind === undefined ? { isPlan: true } : { isKind: true })
  )

  const easings = new Map<Option, ReturnType<typeof easingOf>>()
  const easingAt = (option: Option) => {
    let easing = easings.get(option)
    if (!easing) {
      const { look, m, stats } = option
      easing = easingOf(team, m, look, homes[m].others, stats)
      easings.set(option, easing)
    }
    return easing
  }

  /** Who wears each piece */
  const owners = new Map(
    team.flatMap((build, m) =>
      build.flatMap((i) => (i < 0 ? [] : [[i, m] as const]))
    )
  )
  const piecesOf = ({ found, m }: Option) =>
    found.rows.map((r) => homes[m].wearer.rows[r])
  const builds = new Map<Option, readonly number[]>()
  const buildOf = (option: Option) => {
    let build = builds.get(option)
    if (!build) builds.set(option, (build = piecesOf(option)))
    return build
  }
  /** The pieces the members of a list give up that none of them takes */
  const givenBy = (list: readonly Part[]) => {
    // (its weapon alone, then its sets: the pieces are those of the sets)
    const last = list.filter(({ m }, k) => list[k + 1]?.m !== m)
    const has = last.flatMap(({ option }) => buildOf(option))
    return last.reduce((given, { m }) => given | givenUp(team, m, has), 0)
  }
  const bidders = homes.map((_, m) => {
    const { home } = options[m]
    return bidderOf(stand, m, home ? [home] : [], true)
  })
  const losses = new Map<number, number>()
  /** What a piece is worth to the member who wears it, its weapon and sets the same */
  const lossOf = (m: number, piece: number) => {
    let loss = losses.get(piece)
    if (loss === undefined) {
      const without = bidders[m].bestWithout([piece], [])
      loss = without
        ? damage -
          without.worth +
          MISS_PRICE * damage * (without.miss - homes[m].miss)
        : Number.POSITIVE_INFINITY
      losses.set(piece, (loss = Math.max(0, loss)))
    }
    return loss
  }
  const others = new Map<Option, (readonly Other[] | undefined)[]>()
  /** What could take the place of the piece an option found in a slot: the best few, by its slopes */
  const othersIn = (option: Option, slot: number) => {
    let known = others.get(option)
    if (!known) others.set(option, (known = []))
    const had = known[slot]
    if (had) return had
    const { damage, found, look, m } = option
    const { from, rows, sets } = homes[m].wearer
    const { floor, gains, needGains, plan, prices, scale } = look
    const weightOf = (r: number) => {
      let weight = gains[r]
      for (let c = 0; c < prices.length; c++)
        if (prices[c]) weight += prices[c] * needGains[c][r]
      return weight
    }
    const has = found.rows[slot]
    const isOfSet = sets[has] === plan.a || sets[has] === plan.b
    const list: { piece: number; weight: number }[] = []
    for (let r = from[slot]; r < from[slot + 1]; r++) {
      if (r === has || (isOfSet && sets[r] !== sets[has])) continue
      const weight = weightOf(r)
      if (list.length === OTHERS && !(weight > list[OTHERS - 1].weight))
        continue
      let i = list.length
      for (; i > 0 && list[i - 1].weight < weight; i--);
      list.splice(i, 0, { piece: rows[r], weight })
      if (list.length > OTHERS) list.pop()
    }
    const most = weightOf(has)
    const best = list.map(({ piece, weight }) => ({
      piece,
      loss:
        (damage - floor * scale) * (1 - Math.exp(-Math.max(0, most - weight))),
    }))
    known[slot] = best
    return best
  }
  /**
   * What an option loses without the piece it found in a slot, for the best one left there: one that
   * nobody wears, or that a member of the list gives up
   */
  const lossIn = (option: Option, slot: number, list: readonly Part[]) => {
    const able = othersIn(option, slot)
    for (const { loss, piece } of able) {
      const owner = owners.get(piece)
      if (
        (owner === undefined ||
          owner === option.m ||
          list.some((part) => part.m === owner)) &&
        !list.some((part) => buildOf(part.option)[slot] === piece)
      )
        return loss
    }
    // (none at all, or none of the best few)
    return able.length < OTHERS
      ? option.damage - option.look.floor * option.look.scale
      : able[OTHERS - 1].loss
  }
  /** What a member's best build for what it has does more than the one it wears, once its teammates give up pieces of it */
  const wishes = homes.flatMap((_, m) => {
    const { home } = options[m]
    const gain = home ? home.worth - damage : 0
    if (!home || !(gain > RELEASED * damage)) return []
    const taken = buildOf(home).filter((i) => (owners.get(i) ?? m) !== m)
    return taken.length ? [{ m, gain, taken }] : []
  })
  /** What it costs that changes want the same pieces, or some that a teammate wears, less what those they give up bring */
  const clashOf = (list: readonly Part[]) => {
    let cost = 0
    const isNew = (m: number) => list.some((part) => part.m === m)
    for (let k = 0; k < list.length; k++) {
      // (its weapon alone, then its sets: the pieces are those of the sets)
      if (list[k + 1]?.m === list[k].m) continue
      const { m, option } = list[k]
      for (const [slot, piece] of buildOf(option).entries()) {
        const owner = owners.get(piece)
        if (owner !== undefined && owner !== m && !isNew(owner)) {
          const own = lossIn(option, slot, list)
          if (own > 0) cost += Math.min(own, lossOf(owner, piece))
        }
        for (let l = k + 1; l < list.length; l++) {
          if (list[l].m === m || list[l + 1]?.m === list[l].m) continue
          const other = list[l].option
          if (buildOf(other)[slot] === piece)
            cost += Math.min(
              lossIn(option, slot, list),
              lossIn(other, slot, list)
            )
        }
      }
    }
    for (const { gain, m, taken } of wishes)
      if (
        !isNew(m) &&
        taken.every(
          (piece) =>
            isNew(owners.get(piece)!) &&
            !list.some((part) => buildOf(part.option).includes(piece))
        )
      )
        cost -= gain
    return cost
  }

  const spares = new Float64Array(needs.length)
  const minsNow = needs.map(({ min }) => min)
  const minsBy = new Map<string, readonly number[]>()
  /**
   * What each requirement asks for with the weapons of a list (what two of them do is no sum of what
   * each does alone: Energy given counts for more the fewer particles there are)
   */
  const minsOf = (list: readonly Part[]): ArrayLike<number> => {
    const armed = list.filter(({ kind }) => kind !== undefined)
    if (armed.length < 2) return armed[0]?.mins ?? minsNow
    const kinds = [...arms.kinds]
    for (const { kind, m } of armed) kinds[m] = kind!
    const key = kinds.join()
    let mins = minsBy.get(key)
    if (!mins) minsBy.set(key, (mins = minsWith(kinds)))
    return mins
  }
  /** What parts come to together, one for each member that changes (its weapon's, then its sets') */
  const sumOf = (list: readonly Part[]): Sum => {
    point.set(base)
    let times = 1
    for (const { columns, mores, times: own } of list) {
      times *= own
      for (let k = 0; k < columns.length; k++) point[columns[k]] += mores[k]
    }
    const values = arms.valuesAt(point)
    const mins = minsOf(list)
    for (let r = 0; r < needs.length; r++) {
      let spare = (values[needs[r].at] - mins[r]) / needs[r].scale
      for (const { beyond } of list) spare += beyond[r]
      spares[r] = spare
    }
    let value = values[0] * times - clashOf(list)
    let short = 0
    const given = givenBy(list)
    for (let m = 0; m < needsOf.length; m++) {
      const mine = needsOf[m]
      if (!mine.length) continue
      let option: Option | undefined
      for (const part of list) if (part.m === m) option = part.option
      const { gain, short: more } = option
        ? easingAt(option).gainAt(
            mine.map(
              (r) =>
                ((spares[r] - option.spares[r]) * needs[r].scale) /
                (option.arms.needs[r] ?? needs[r]).scale
            ),
            given
          )
        : gainOf(m, spares, given)
      value += gain
      short += more
    }
    return { value, short }
  }
  for (const { m, option } of changes)
    for (const n of homes.keys())
      if (n !== m) stand.lookFor(n, option.spares, m)
  /** What teammates gain by one change */
  const reliefs = changes.map(({ m, option }, i): Gain => {
    const given = givenBy([parts[i]])
    let gain = 0
    let short = 0
    for (const n of homes.keys()) {
      if (n === m) continue
      const own = gainOf(n, option.spares, given)
      gain += own.gain
      short += own.short
    }
    return { gain, short }
  })
  const alone = reliefs.map(({ gain, short }, i): Sum => {
    const { option } = changes[i]
    return {
      value: option.damage - clashOf([parts[i]]) + gain,
      short: option.found.miss + short,
    }
  })

  /** A member's weapon and its sets as one part, with the pieces for both once they are looked at */
  const pairs = new Map<string, Part>()
  const pairOf = (kind: number, plan: number) => pairs.get(`${kind},${plan}`)
  const lookAt = (kind: number, plan: number, option: Option) =>
    pairs.set(`${kind},${plan}`, partOf(option, { isKind: true, isPlan: true }))
  for (const { pairs: looked } of options)
    for (const option of looked) {
      const placeOf = (isIt: (change: Change) => boolean) =>
        changes.findIndex((change) => change.m === option.m && isIt(change))
      const kind = placeOf((change) => change.kind === option.kind)
      const plan = placeOf(
        (change) => !!change.plan && isSamePlan(change.plan, option.plan)
      )
      if (kind >= 0 && plan >= 0) lookAt(kind, plan, option)
    }
  const bares = new Map<number, Part>()
  const bareOf = (i: number) => {
    let bare = bares.get(i)
    if (!bare)
      bares.set(
        i,
        (bare = partOf(changes[i].option, { isBare: true, isKind: true }))
      )
    return bare
  }
  /** The sets a weapon of the same member goes with in a list (-1: none) */
  const setsWith = (list: readonly number[], i: number) =>
    changes[i].plan
      ? -1
      : (list.find((j) => changes[j].m === changes[i].m && changes[j].plan) ??
        -1)
  return {
    changes,
    alone,
    reliefAlone: reliefs.map(({ gain }) => gain),
    /** What two changes or more come to */
    sumTogether: (list: readonly number[]): Sum =>
      sumOf(
        list.flatMap((i) => {
          const { m, plan } = changes[i]
          if (!plan) {
            const sets = setsWith(list, i)
            if (sets < 0) return parts[i]
            return pairOf(i, sets) ?? [bareOf(i), parts[sets]]
          }
          return list.some((j) => changes[j].m === m && !changes[j].plan)
            ? []
            : parts[i]
        })
      ),
    /** Looks at the weapons and sets of a list that were not looked at together: whether there were any */
    lookCloser: (list: readonly number[]) => {
      let isNew = false
      for (const i of list) {
        const sets = setsWith(list, i)
        if (sets < 0 || pairOf(i, sets)) continue
        const { kind, m, option } = changes[i]
        const plan = changes[sets].plan!
        const both = optionAt(stand, m, { kind: kind!, plan })
        if (both) lookAt(i, sets, both)
        // (no build for both)
        else pairs.set(`${i},${sets}`, { ...parts[i], option, times: 0 })
        isNew = true
      }
      return isNew
    },
  }
}
export type Sums = ReturnType<typeof createSums>
