import type { LookSearch } from './lookSearch'
import type { PieceRanks } from './pieceRanks'
import { tradesOf } from './pieceTrades'
import { SLOTS } from './setPlans'
import type { Look, Looks } from './teamLooks'
import { spareOf } from './teamLooks'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'

/** A requirement moved by less than this share of it is as it was */
export const MOVED = 1e-6
/** What a share short of a requirement costs a build that easier ones are told by, and how short it may be */
const SHORT_PRICE = 2
const SHORT = 0.02

/** What a member's damage gains over the build it has, and how far a requirement stays out of reach */
export interface Gain {
  gain: number
  short: number
}
export const NO_GAIN: Gain = { gain: 0, short: 0 }

type Team = readonly (readonly number[])[]
const bitOf = (m: number, slot: number) => 1 << (m * SLOTS + slot)
/** The pieces a member gives up when these are worn instead, a bit for each slot of each member */
export const givenUp = (team: Team, m: number, has: readonly number[]) =>
  team[m].reduce(
    (given, i, s) => (i < 0 || has.includes(i) ? given : given | bitOf(m, s)),
    0
  )

/** What a build has of each requirement beyond its minimum, in shares of it, and its damage */
interface Reach {
  spares: readonly number[]
  damage: number
  /** The pieces it takes from teammates, as those given up */
  takes: number
}
const bySpare = (x: Reach, y: Reach) =>
  y.spares[0] - x.spares[0] || y.damage - x.damage
/** The builds that no other beats in all, from the most of the first requirement on */
const unbeaten = (builds: readonly Reach[]) => {
  const best: Reach[] = []
  for (const next of [...builds].sort((x, y) => y.damage - x.damage))
    if (!best.some(({ spares }) => spares.every((x, c) => x >= next.spares[c])))
      best.push(next)
  return best.sort(bySpare)
}
/**
 * The most damage with `more` to spare of each requirement, and how far that is out of reach: by the
 * builds that take only what is given up
 */
const damageAt = (
  builds: readonly Reach[],
  more: readonly number[],
  given: number,
  within = SHORT
) => {
  let damage = 0
  let nearest: Reach | undefined
  let least = Number.POSITIVE_INFINITY
  for (const build of builds) {
    if (build.takes & ~given) continue
    let short = 0
    for (let c = 0; c < more.length; c++)
      short += Math.max(0, -more[c] - build.spares[c])
    if (short <= within)
      damage = Math.max(damage, build.damage * (1 - SHORT_PRICE * short))
    else {
      if (short < least) {
        nearest = build
        least = short
      }
      // (those after it have less)
      if (more.length === 1) break
    }
  }
  return damage || !nearest
    ? { damage, short: 0 }
    : { damage: nearest.damage, short: least }
}

/**
 * What a member can do when its requirements ask less (or more) of it than now, its weapon and sets
 * the same: told by what its builds trade between them and its damage, and by those looked for at
 * just what a teammate's change makes of them
 */
export function createEasings(
  wearers: readonly Wearer[],
  { keepsRules }: PieceRanks,
  { createLook, valuesWith }: Looks,
  { lookClosely, refineLook }: LookSearch
) {
  /** The pieces `m` may wear that its teammates (all but `but`) have on, by row */
  const takenFor = (team: Team, m: number, but = m) => {
    const { rowOf, rows } = wearers[m]
    const taken = new Uint8Array(rows.length)
    for (const [n, build] of team.entries())
      if (n !== m && n !== but)
        for (const i of build) {
          const r = rowOf.get(i)
          if (r !== undefined) taken[r] = 1
        }
    return taken
  }

  /** `others`: the team's stats without its pieces, `stats`: those of the build it has */
  const easingOf = (
    team: Team,
    m: number,
    look: Look,
    others: Float64Array,
    stats: Float64Array
  ) => {
    const wearer = wearers[m]
    const { needs, scale } = look
    const reachOf = (own: Float64Array, takes = 0): Reach => {
      const values = valuesWith(wearer, look, own)
      return {
        spares: needs.map((need) => spareOf(need, values)),
        damage: values[0],
        takes,
      }
    }
    const wears = reachOf(stats)
    const tradesWithout = (without?: Uint8Array) =>
      unbeaten([
        wears,
        ...needs.flatMap((_, c) =>
          tradesOf(wearer, look, c, { without }).flatMap(({ rows }) =>
            keepsRules(wearer, rows) ? [reachOf(statsOfRows(wearer, rows))] : []
          )
        ),
      ])
    let known: Reach[] | undefined
    const knownNow = () => (known ??= tradesWithout(takenFor(team, m)))
    let free: Reach[] | undefined
    const asIs = needs.map(() => 0)

    const looked = new Set<string>()
    /** Looks for its build with `more` to spare, with the pieces of `by` and without */
    const lookAt = (more: readonly number[], by: number) => {
      const key = `${by},${more.map((x) => x.toFixed(4))}`
      if (looked.has(key)) return
      looked.add(key)
      const { rows: pieces } = wearer
      for (const but of [by, m]) {
        const eased = createLook(wearer, others, look, 1)
        eased.needs = needs.map((need, c) => ({
          ...need,
          min: need.min - more[c] * need.scale,
        }))
        const without = takenFor(team, m, but)
        if (!lookClosely(wearer, eased, stats, without)) return
        refineLook(wearer, eased, 0, without)
        const rows = eased.found?.rows
        if (!rows) return
        const takes = rows.reduce(
          (bits, r, s) =>
            team[by][s] === pieces[r] ? bits | bitOf(by, s) : bits,
          0
        )
        const builds = knownNow()
        builds.push(reachOf(statsOfRows(wearer, rows), takes))
        builds.sort(bySpare)
        if (!takes) return
      }
    }
    return {
      /** What it gains with `more` to spare of each requirement, `given`: what its teammates give up */
      gainAt: (more: readonly number[], given = 0): Gain => {
        const { damage, spares } = wears
        if (more.every((x, c) => Math.abs(x) <= 1e-9 && spares[c] >= 0))
          return NO_GAIN
        let best = damageAt(knownNow(), more, 0)
        let had = damage
        if (given) {
          // (what they bring as it is counts apart)
          const now = damageAt(knownNow(), asIs, given, 0).damage
          const then = damageAt(knownNow(), more, given)
          const gain = then.damage - Math.max(damage, now)
          if (then.short < best.short || gain > best.damage - damage) {
            best = then
            had = Math.max(damage, now)
          }
        }
        // (few pieces may leave no way but to take a teammate's)
        if (best.short) {
          best = damageAt((free ??= tradesWithout()), more, 0)
          had = damage
        }
        return { gain: (best.damage - had) * scale, short: best.short }
      },
      /** Looks closer at what it does with `more` to spare, and as it is, beside a change of `by` */
      lookFor: (more: readonly number[], by: number) => {
        if (!more.some((x) => Math.abs(x) > MOVED)) return
        lookAt(asIs, by)
        lookAt(more, by)
      },
    }
  }
  return { easingOf, takenFor }
}
export type Easings = ReturnType<typeof createEasings>
