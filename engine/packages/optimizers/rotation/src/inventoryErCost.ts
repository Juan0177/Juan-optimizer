import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'

/** A build's damage and Energy Recharge (%) */
export interface BuildWorth {
  damage: number
  er: number
}

/** The most Energy Recharge (%) a build has, and what it deals less than one that needs none */
export interface ErStep {
  er: number
  cost: number
}

export interface InventoryErJob {
  /** The build its member wears, and all the artifacts it may use */
  own: readonly ICachedArtifact[]
  pool: readonly ICachedArtifact[]
  /** An artifact's stats and set, as `worthOf` reads them */
  valuesOf: (art: ICachedArtifact) => Record<string, number>
  /** A build of such pieces, everything else about the team as it is */
  worthOf: (pieces: readonly Record<string, number>[]) => BuildWorth
  /** Whether a build keeps to its member's set rules */
  isAllowed: (arts: readonly ICachedArtifact[]) => boolean
}

/** Four pieces of this many sets are looked at, and two and two of this many pairs of them… */
const FOURS = 3
const PAIRS = 4
/** …and of this many that give Energy Recharge */
const ER_PAIRS = 2
/** Which two of four slots the first set of a pair takes */
const TWO_OF_FOUR = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3],
] as const

/** What something adds to a build, about: damage, and Energy Recharge (%) */
interface Adds {
  worth: number
  er: number
}
type Piece = Adds & { art: ICachedArtifact }
type Picks = Adds & { arts: ICachedArtifact[] }

/** Those that no other one with as much Energy Recharge is worth more than, most of it first */
function worthHaving<T extends Adds>(all: readonly T[]): T[] {
  let most = Number.NEGATIVE_INFINITY
  return [...all]
    .sort((a, b) => b.er - a.er || b.worth - a.worth)
    .filter(({ worth }) => {
      if (worth <= most) return false
      most = worth
      return true
    })
}

/** More Energy Recharge (%) than artifacts can have */
const MOST_ER = 400
/** What is worth the most with each % of Energy Recharge, slot by slot, and how it came to that */
const picked = Array.from({ length: allArtifactSlotKeys.length + 1 }, () => ({
  worth: new Float64Array(MOST_ER),
  er: new Float64Array(MOST_ER),
  piece: new Int32Array(MOST_ER),
  before: new Int32Array(MOST_ER),
}))
picked[0].worth.fill(Number.NEGATIVE_INFINITY)
picked[0].worth[0] = 0

/** One piece a slot, those worth having with what their sets add; `isRainbow`: each of another set */
function picksOf(
  slots: readonly (readonly Piece[])[],
  bonus: Adds = { worth: 0, er: 0 },
  isRainbow = false
): Picks[] {
  const hasSet = (slot: number, at: number, { art }: Piece) => {
    for (let own = at; slot > 0; slot--) {
      const { art: had } = slots[slot - 1][picked[slot].piece[own]]
      if (had.setKey === art.setKey) return true
      own = picked[slot].before[own]
    }
    return false
  }
  slots.forEach((pieces, slot) => {
    const from = picked[slot]
    const to = picked[slot + 1]
    to.worth.fill(Number.NEGATIVE_INFINITY)
    for (let had = 0; had < MOST_ER; had++) {
      if (from.worth[had] === Number.NEGATIVE_INFINITY) continue
      for (let i = 0; i < pieces.length; i++) {
        const er = from.er[had] + pieces[i].er
        const worth = from.worth[had] + pieces[i].worth
        const at = Math.floor(er)
        if (worth <= to.worth[at]) continue
        if (isRainbow && hasSet(slot, had, pieces[i])) continue
        to.worth[at] = worth
        to.er[at] = er
        to.piece[at] = i
        to.before[at] = had
      }
    }
  })
  const last = picked[slots.length]
  const picks: Picks[] = []
  let most = Number.NEGATIVE_INFINITY
  for (let at = MOST_ER - 1; at >= 0; at--) {
    if (last.worth[at] <= most) continue
    most = last.worth[at]
    const arts: ICachedArtifact[] = []
    for (let slot = slots.length, own = at; slot > 0; slot--) {
      arts.push(slots[slot - 1][picked[slot].piece[own]].art)
      own = picked[slot].before[own]
    }
    picks.push({ worth: most + bonus.worth, er: last.er[at] + bonus.er, arts })
  }
  return picks
}

/** What each artifact and set adds to the build worn, each on its own */
function additions({ own, pool, valuesOf, worthOf }: InventoryErJob) {
  const sets = [...new Set(pool.map((art) => art.setKey))]
  const isSet = new Set<string>([...sets, ...own.map((art) => art.setKey)])
  const statsOf = (art: ICachedArtifact) =>
    Object.entries(valuesOf(art)).filter(
      ([key, value]) => value && !isSet.has(key)
    )
  const worn = own.map(valuesOf)
  const { damage } = worthOf(worn)
  const units = new Map<string, number>()
  const worthOfStat = ([stat, value]: [string, number]) => {
    if (!units.has(stat))
      units.set(
        stat,
        (worthOf([...worn, { [stat]: value }]).damage - damage) / value
      )
    return units.get(stat)! * value
  }
  const pieces = pool.map((art): Piece => {
    const stats = statsOf(art)
    const er = stats.find(([stat]) => stat === 'enerRech_')?.[1] ?? 0
    return {
      art,
      worth: stats.reduce((sum, stat) => sum + worthOfStat(stat), 0),
      er: er * 100,
    }
  })
  const bare = own.map((art) => Object.fromEntries(statsOf(art)))
  const none = worthOf(bare)
  const bonusesOf = (count: number) =>
    new Map(
      sets.map((set) => {
        const { damage, er } = worthOf([...bare, { [set]: count }])
        return [set, { worth: damage - none.damage, er: er - none.er }]
      })
    )
  return { sets, pieces, twos: bonusesOf(2), fours: bonusesOf(4) }
}

/** The builds that may have the least to lose for their Energy Recharge */
function* likelyBuilds(job: InventoryErJob): Generator<Picks> {
  const { sets, pieces, twos, fours } = additions(job)
  // (a slot the inventory has nothing for stays empty)
  const bySlot = allArtifactSlotKeys
    .map((slot) => pieces.filter(({ art }) => art.slotKey === slot))
    .filter((all) => all.length)
  const any = bySlot.map(worthHaving)
  const slots = any.map((_, slot) => slot)
  /** The slot four pieces of the sets looked at leave to any other one */
  const free = slots.length > 4 ? slots : [-1]
  const ofSet = new Map<ArtifactSetKey, Piece[][]>()
  const piecesOf = (set: ArtifactSetKey) => {
    if (!ofSet.has(set))
      ofSet.set(
        set,
        bySlot.map((all) =>
          worthHaving(all.filter(({ art }) => art.setKey === set))
        )
      )
    return ofSet.get(set)!
  }
  yield* picksOf(any)
  const ofAll = slots.map((slot) => sets.flatMap((set) => piecesOf(set)[slot]))
  // (either way round: which sets a build has so far is not all it keeps apart)
  yield* picksOf(ofAll, undefined, true)
  yield* picksOf([...ofAll].reverse(), undefined, true)
  const worn = sets.filter(
    (set) => job.own.filter((art) => art.setKey === set).length >= 4
  )
  const byWorth = [...sets].sort(
    (a, b) => fours.get(b)!.worth - fours.get(a)!.worth
  )
  for (const set of new Set([...worn, ...byWorth.slice(0, FOURS)])) {
    const four = piecesOf(set)
    const bonus = fours.get(set)!
    yield* picksOf(four, bonus)
    for (const off of free)
      yield* picksOf(
        four.map((own, slot) => (slot === off ? any[slot] : own)),
        bonus
      )
  }
  const pairs = sets
    .flatMap((a, i) => sets.slice(i + 1).map((b) => ({ a, b })))
    .map(({ a, b }) => {
      const [x, y] = [twos.get(a)!, twos.get(b)!]
      return { a, b, worth: x.worth + y.worth, er: x.er + y.er }
    })
    .sort((x, y) => y.worth - x.worth)
  const withEr = pairs.filter(({ er }) => er > 1)
  for (const pair of new Set([
    ...pairs.slice(0, PAIRS),
    ...withEr.slice(0, ER_PAIRS),
  ]))
    for (const off of free) {
      const rest = slots.filter((slot) => slot !== off)
      for (const two of TWO_OF_FOUR) {
        const ofA = two.map((at) => rest[at])
        yield* picksOf(
          slots.map((slot) =>
            slot === off
              ? any[slot]
              : piecesOf(ofA.includes(slot) ? pair.a : pair.b)[slot]
          ),
          pair
        )
      }
    }
}

/**
 * What Energy Recharge costs a member with the artifacts it may use, step by step from what a build
 * that needs none has. What each stat and set adds to the build it wears tells which builds to look
 * at; what those come to is worked out.
 */
export function inventoryErSteps(job: InventoryErJob): ErStep[] {
  const { own, valuesOf, worthOf, isAllowed } = job
  const likely = [...likelyBuilds(job)].filter(({ arts }) => isAllowed(arts))
  const builds = worthHaving(likely).map(({ arts }) => arts)
  const steps = worthHaving(
    [own, ...builds].map((arts) => {
      const { damage, er } = worthOf(arts.map(valuesOf))
      return { worth: damage, er }
    })
  ).reverse()
  return steps.map(({ er, worth }) => ({ er, cost: steps[0].worth - worth }))
}
