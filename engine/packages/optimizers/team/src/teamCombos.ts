import { createComboTries } from './comboTries'
import type { Easings } from './easings'
import { MOVED } from './easings'
import type { SetPlan } from './setPlans'
import { allSlots } from './setPlans'
import type { Options, TeamOffers } from './teamOffers'
import type { Stand } from './teamStand'
import { MISS_PRICE } from './teamStand'
import type { Change, Sum } from './teamSums'
import { createSums } from './teamSums'
import type { TeamWeapons } from './teamWeapons'
import type { FoundTeam } from './wholeTeam'

/** Changes in one combination */
const MOST_CHANGES = 5
/** Two changes that each lose this share of the damage are not looked at together */
const POOR = 0.25
/** The combinations of each size that grow: by their worth, by it with misses cheap, and those that lack a copy or pieces */
const BEAM = 400
const LOW_PRICE = 1
/** ... and how many of the next size are told exactly, the likeliest by what each two of them do */
const TOLD = 500
/** How many may be tried */
const KEPT = 400
/** Worth no more than its parts by this share of the damage, a combination is left to them */
const APART = 0.0005
/** ... or less than them by this, where two move the same requirement: that is told least well */
const APART_ON_NEED = -0.003
/** What one change alone is held back by: the team was settled with it to choose from, but for what its teammates do about it */
const ALONE = 0.01
/** Weapons with sets looked at closer before one is tried */
const LOOKS = 60
/** What a requirement missed costs the team a combination leads to, in log damage */
const MISSED = 3

/** Weapons and sets changed at once, on one member or several */
export interface Combo {
  changes: readonly Change[]
  /** The team's damage it may lead to, by its parts and by what those tried before it gave */
  expected: number
  /** ... told the team it did lead to (none: its pieces do not go together) */
  gave: (found: FoundTeam | undefined) => void
}

/** The `most` highest of the numbers given, each with its place */
const createHighest = (most: number) => {
  const worths = new Float64Array(most)
  const places = new Int32Array(most)
  let size = 0
  const swap = (a: number, b: number) => {
    const worth = worths[a]
    const place = places[a]
    worths[a] = worths[b]
    places[a] = places[b]
    worths[b] = worth
    places[b] = place
  }
  const sink = (from: number) => {
    for (let at = from; ; ) {
      let low = at
      for (const child of [2 * at + 1, 2 * at + 2])
        if (child < size && worths[child] < worths[low]) low = child
      if (low === at) return
      swap(at, low)
      at = low
    }
  }
  return {
    add: (worth: number, place: number) => {
      if (size < most) {
        let at = size++
        worths[at] = worth
        places[at] = place
        for (; at > 0; at = (at - 1) >> 1) {
          const parent = (at - 1) >> 1
          if (worths[parent] <= worths[at]) break
          swap(parent, at)
        }
      } else if (worth > worths[0]) {
        worths[0] = worth
        places[0] = place
        sink(0)
      }
    },
    places: () => places.subarray(0, size),
  }
}

/**
 * Changes of several members at once that may be worth more together than apart, such as a weapon or
 * a set handed from one to another: the likeliest first, each next one when asked for
 */
export function createCombos(
  stand: Stand,
  options: readonly Options[],
  easings: Easings,
  offers: Pick<TeamOffers, 'bidderOf' | 'optionAt'>,
  {
    copiesOf,
    leftFor,
  }: Pick<TeamWeapons, 'leftFor'> & { copiesOf: (kind: number) => number }
) {
  const { arms, damage, homes, needsOf, spares } = stand
  const { needs } = arms
  const { alone, changes, lookCloser, reliefAlone, sumTogether } = createSums(
    stand,
    options,
    easings,
    offers
  )
  const n = changes.length
  const worthOf = ({ short, value }: Sum, price = MISS_PRICE) =>
    value - price * damage * short
  const worthAlone = alone.map((sum) => worthOf(sum))
  /** A member's weapon and its sets each change once */
  const isSame = (i: number, j: number) =>
    changes[i].m === changes[j].m && !changes[i].plan === !changes[j].plan

  const changesOf = (isIt: (change: Change) => boolean) =>
    homes.map((_, m) =>
      changes.flatMap((change, i) =>
        change.m === m && isIt(change) ? [i] : []
      )
    )
  const weaponsBy = changesOf(({ plan }) => !plan)
  const setsBy = changesOf(({ plan }) => !!plan)

  /** The weapons held with a list's changes */
  const kindsWith = (list: readonly number[]) => {
    const kinds = [...arms.kinds]
    for (const i of list)
      kinds[changes[i].m] = changes[i].kind ?? kinds[changes[i].m]
    return kinds
  }
  /** The members with more copies of their weapon in use than there are, those that just took it apart */
  const overWeapons = (kinds: readonly number[]) =>
    [...kinds.keys()]
      .filter(
        (m) =>
          kinds.filter((kind) => kind === kinds[m]).length > copiesOf(kinds[m])
      )
      .map((m) => ({ m, isNew: kinds[m] !== arms.kinds[m] }))
  /**
   * The changes one of which has to come where a member holds its own weapon that is not ticked while
   * one that is is left: its own, or, when that is its change, a teammate's to take what is left
   */
  const ownWeaponLacks = (kinds: readonly number[]) =>
    [...kinds.keys()].flatMap((m) => {
      const left = leftFor(kinds, m)
      if (!left.length) return []
      const isNew = kinds[m] !== arms.kinds[m]
      return [
        weaponsBy.flatMap((mine, n) =>
          (n === m) === isNew
            ? []
            : mine.filter((i) => left.includes(changes[i].kind!))
        ),
      ]
    })
  /** By set, how many pieces of it there are in each slot, and how many of it each member wears */
  const piecesOf = new Map<string, readonly number[]>()
  for (const { wearer } of homes)
    for (const [set, setKey] of wearer.setKeys.entries()) {
      const { groups, setKeys } = wearer
      const had = piecesOf.get(setKey)
      piecesOf.set(
        setKey,
        allSlots.map((s) => {
          const g = s * setKeys.length + set
          return Math.max(had?.[s] ?? 0, groups[g + 1] - groups[g])
        })
      )
    }
  /** The members that want a set there are too few pieces of, those that just took it apart */
  const overSets = (list: readonly number[]) => {
    const wanted = new Map<
      string,
      { m: number; count: number; isNew: boolean }[]
    >()
    for (const [m, { plan: worn, wearer }] of homes.entries()) {
      const changed = list.find((i) => changes[i].m === m && changes[i].plan)
      const { a, b, n } = changed === undefined ? worn : changes[changed].plan!
      for (const [set, count] of [
        [a, n],
        [b, 2],
      ])
        if (set >= 0) {
          const setKey = wearer.setKeys[set]
          wanted.set(setKey, [
            ...(wanted.get(setKey) ?? []),
            { m, count, isNew: changed !== undefined },
          ])
        }
    }
    return [...wanted].flatMap(([setKey, by]) =>
      by.length > 1 &&
      piecesOf
        .get(setKey)!
        .reduce((sum, count) => sum + Math.min(count, by.length), 0) <
        by.reduce((sum, { count }) => sum + count, 0)
        ? [by]
        : []
    )
  }
  /**
   * The changes one of which has to come with a list, for there to be enough copies of the weapons
   * and pieces of the sets (none: there are; undefined: none would do)
   */
  const lackOf = (list: readonly number[]): readonly number[] | undefined => {
    const lacks: number[] = []
    const kinds = kindsWith(list)
    const weapons = overWeapons(kinds)
    for (const others of ownWeaponLacks(kinds)) {
      if (!others.length) return undefined
      lacks.push(...others)
    }
    for (const [by, over] of [
      ...(weapons.length ? [[weaponsBy, weapons] as const] : []),
      ...overSets(list).map((over) => [setsBy, over] as const),
    ]) {
      const givers = over.filter(({ isNew }) => !isNew)
      if (!givers.length) return undefined
      lacks.push(...givers.flatMap(({ m }) => by[m]))
    }
    return lacks
  }
  /** By a list, whether the team can have just that */
  const possible = new Map<string, boolean>()
  const isPossible = (list: readonly number[]) => {
    const key = list.join()
    let is = possible.get(key)
    if (is === undefined) possible.set(key, (is = lackOf(list)?.length === 0))
    return is
  }

  interface Known {
    list: readonly number[]
    sum: Sum
    worth: number
    /** What else has to change (`lackOf`) */
    lacks: readonly number[]
  }
  const known = (
    list: readonly number[],
    sum = sumTogether(list)
  ): Known | undefined => {
    const lacks = lackOf(list)
    return lacks && { list, sum, worth: worthOf(sum), lacks }
  }
  const bestOf = (list: readonly Known[], most: number, price = MISS_PRICE) =>
    list
      .map((one) => ({ one, worth: worthOf(one.sum, price) }))
      .sort((x, y) => y.worth - x.worth)
      .slice(0, most)
      .map(({ one }) => one)
  const isOpen = ({ lacks }: Known) => !lacks.length

  /** The requirements of its teammates that each change moves, a bit for each, and those of a member */
  const moves = changes.map(({ m, option }) =>
    needs.reduce(
      (bits, { by }, r) =>
        by !== m && Math.abs(option.spares[r] - spares[r]) > MOVED
          ? bits | (1 << r)
          : bits,
      0
    )
  )
  const askedOf = needsOf.map((mine) =>
    mine.reduce((bits, r) => bits | (1 << r), 0)
  )
  /** The sets each member wears, and those each change gives it */
  const setsOf = (m: number, plan: SetPlan | undefined) =>
    plan
      ? [plan.a, plan.b]
          .filter((set) => set >= 0)
          .map((set) => homes[m].wearer.setKeys[set])
      : []
  const worn = homes.map(({ plan }, m) => setsOf(m, plan))
  const given = changes.map(({ m, plan }) => setsOf(m, plan))
  /**
   * Whether two changes may do more together than each does alone: on one member, where one takes a
   * set or a weapon the other gives up, or where they move the same requirement
   */
  const isTied = (i: number, j: number) => {
    const { kind: kindI, m } = changes[i]
    const { kind: kindJ, m: n } = changes[j]
    if (m === n) return true
    if (moves[i] & (askedOf[n] | moves[j]) || moves[j] & askedOf[m]) return true
    if (kindI === undefined && kindJ === undefined)
      return (
        given[i].some((set) => worn[n].includes(set)) ||
        given[j].some((set) => worn[m].includes(set))
      )
    return kindI === arms.kinds[n] || kindJ === arms.kinds[m]
  }

  /** What two changes do together beyond what each does */
  const moreValue = new Float64Array(n * n)
  const moreShort = new Float64Array(n * n)
  const isPoor = alone.map(
    (sum) => worthOf(sum, LOW_PRICE) < damage * (1 - POOR)
  )
  let level: Known[] = []
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (isSame(i, j) || (isPoor[i] && isPoor[j])) continue
      if (!isTied(i, j)) {
        // (what each does to the damage times what the other does)
        moreValue[i * n + j] = moreValue[j * n + i] =
          ((alone[i].value - damage) * (alone[j].value - damage)) / damage
        continue
      }
      const sum = sumTogether([i, j])
      moreValue[i * n + j] = moreValue[j * n + i] =
        sum.value - alone[i].value - alone[j].value + damage
      moreShort[i * n + j] = moreShort[j * n + i] =
        sum.short - alone[i].short - alone[j].short
      const apart = moves[i] & moves[j] ? APART_ON_NEED : APART
      // (what is no more than its parts is left to them, where they can go alone)
      if (
        worthOf(sum) <= worthAlone[i] + worthAlone[j] - (1 - apart) * damage &&
        isPossible([i]) &&
        isPossible([j])
      )
        continue
      const pair = known([i, j], sum)
      if (pair) level.push(pair)
    }
  const open = [
    ...alone.flatMap((sum, i) => known([i], sum) ?? []).filter(isOpen),
    ...bestOf(level.filter(isOpen), KEPT),
  ]
  const told = new Map<string, number>()
  /** What a list of changes is worth: of two, by what they do together */
  const worthOfList = (list: readonly number[]) => {
    if (list.length < 2) return worthAlone[list[0]]
    const key = list.join()
    let worth = told.get(key)
    if (worth === undefined) told.set(key, (worth = worthOf(sumTogether(list))))
    return worth
  }
  const all = changes.map((_, i) => i)
  for (let size = 3; size <= MOST_CHANGES && level.length; size++) {
    const whole = level.filter(isOpen)
    const growing = [
      ...new Set([
        ...bestOf(whole, BEAM),
        ...bestOf(whole, BEAM, LOW_PRICE),
        ...bestOf(
          level.filter((one) => !isOpen(one)),
          BEAM
        ),
      ]),
    ]
    const likeliest = createHighest(TOLD * 2)
    for (const [g, { lacks, list, sum }] of growing.entries())
      for (const i of lacks.length ? lacks : all) {
        if (list.some((j) => i === j || isSame(i, j))) continue
        let value = sum.value + alone[i].value - damage
        let missed = sum.short + alone[i].short
        for (const j of list) {
          value += moreValue[i * n + j]
          missed += moreShort[i * n + j]
        }
        likeliest.add(
          value - MISS_PRICE * damage * Math.max(0, missed),
          g * n + i
        )
      }
    const lists = new Map<string, readonly number[]>()
    for (const place of likeliest.places()) {
      const list = [...growing[Math.floor(place / n)].list, place % n].sort(
        (a, b) => a - b
      )
      lists.set(list.join(), list)
    }
    level = [...lists.values()]
      .flatMap((list) => known(list) ?? [])
      .filter(({ list, worth }) =>
        list.every((i) => {
          const rest = list.filter((j) => j !== i)
          return (
            worthOfList(rest) + worthAlone[i] - (1 - APART) * damage < worth ||
            !isPossible(rest) ||
            !isPossible([i])
          )
        })
      )
    open.push(...level.filter(isOpen))
  }
  const tries = createComboTries(
    bestOf(open, KEPT).map(({ list, worth }) => ({
      list,
      worth,
      held:
        list.length < 2
          ? Math.max(0, ALONE * damage - Math.abs(reliefAlone[list[0]]))
          : 0,
    }))
  )
  let looks = LOOKS
  return {
    /** The likeliest combination not tried yet */
    next(): Combo | undefined {
      for (;;) {
        const best = tries.likeliest()
        if (!best) return undefined
        const { expected, guess } = best
        const { list } = guess
        if (looks > 0 && lookCloser(list)) {
          looks--
          guess.worth = worthOf(sumTogether(list))
          continue
        }
        const worth = list.length < 2 ? guess.worth : worthOf(sumTogether(list))
        if (Math.abs(worth - guess.worth) > 1e-9 * damage) {
          guess.worth = worth
          continue
        }
        const learn = tries.take(guess)
        return {
          changes: list.map((i) => changes[i]),
          expected,
          // (the damage as the stand counts it, which leaves out its play's scale)
          gave: (found) => {
            if (found)
              learn((found.value / arms.scale) * Math.exp(-MISSED * found.miss))
          },
        }
      }
    },
  }
}
