import { Heap } from '@genshin-optimizer/common/util'
import type { PieceRanks } from './pieceRanks'
import { tradesOf } from './pieceTrades'
import type { PlayLean } from './playLeans'
import { openIn, spanOf } from './playLeans'
import type { Look, Looks } from './teamLooks'
import type { Option, Options } from './teamOffers'
import type { Stand } from './teamStand'
import type { TeamWeapons } from './teamWeapons'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'
import type { Arms, FoundTeam, WholeTeam } from './wholeTeam'

/** What is told to do this much less than the best may do more in its own play (`openIn`) */
export const NEAR = 0.012
/** Amounts of a stat the play answers to that count as others, in shares of its table */
const STEP = 0.04
/** Builds kept of each, the best */
const EACH = 2
/** Teams put together of them, and the steps to */
const TEAMS = 400
const STEPS = 20_000

/** A build of a member with a weapon, and the team's damage with it */
interface NearBuild {
  kind: number
  build: readonly number[]
  worth: number
}

/**
 * The teams about as good as the best one found, for each amount of what the play answers to the best:
 * a rotation that reads the builds changes in small jumps with them (a hit just in or out of a buff),
 * so only its own play tells how good each really is
 */
export function createNearTeams(
  { armsOf, leans, scoreOf }: WholeTeam,
  { handOut }: Pick<TeamWeapons, 'handOut'>,
  wearers: readonly Wearer[],
  { keepsRules }: PieceRanks,
  { takeSlopes, valuesWith }: Looks,
  near = NEAR
) {
  /** What each row of a member gives of the stats the play answers to */
  const readsOf = wearers.map(({ live, rows, stats, width }) =>
    leans.flatMap((lean) => {
      const span = spanOf(lean)
      const from = lean.from.flatMap(([column, times]) => {
        const j = live.indexOf(column)
        return j < 0 ? [] : [[j, times / span] as const]
      })
      if (!from.length) return []
      return [
        Float64Array.from(rows, (_, r) =>
          from.reduce(
            (sum, [j, times]) => sum + stats[r * width + j] * times,
            0
          )
        ),
      ]
    })
  )

  /** An option's builds that do nearly as much as the team as it is, the best of each amount */
  const buildsOf = (
    stand: Stand,
    { kind, look, m }: Option,
    into: Map<string, NearBuild[]>
  ) => {
    const { found } = look
    const wearer = wearers[m]
    const least = stand.damage * (1 - near)
    if (!found || found.miss || found.damage * look.scale + look.relief < least)
      return
    const own: Look = {
      ...look,
      spare: look.spare.slice(),
      gains: look.gains.slice(),
      needGains: look.needGains.map((row) => row.slice()),
    }
    if (!takeSlopes(wearer, own, statsOfRows(wearer, found.rows))) return
    // (in log damage above the floor, as the slopes count it)
    const than = Math.log((least - look.relief) / look.scale - look.floor)
    const reads = readsOf[m]
    // (a build without the pieces its teammates wear goes with theirs as they are)
    const taken = stand.takenFor(m)
    const tried = new Set<string>()
    const add = (rows: readonly number[]) => {
      const name = rows.join()
      if (tried.has(name) || !keepsRules(wearer, rows)) return
      tried.add(name)
      const values = valuesWith(wearer, look, statsOfRows(wearer, rows))
      if (look.needs.some(({ at, min }) => !(values[at] >= min))) return
      const worth = values[0] * look.scale + look.relief
      if (!(worth >= least)) return
      const amounts = reads.map((gives) =>
        Math.round(rows.reduce((sum, r) => sum + gives[r], 0) / STEP)
      )
      const isFree = !rows.some((r) => taken[r])
      const key = `${kind}|${isFree}|${amounts.join()}`
      const same = into.get(key) ?? []
      if (!same.length) into.set(key, same)
      const build = rows.map((r) => wearer.rows[r])
      if (same.some((one) => one.build.every((i, s) => i === build[s]))) return
      same.push({ kind, build, worth })
      same.sort((x, y) => y.worth - x.worth)
      if (same.length > EACH) same.pop()
    }
    add(found.rows)
    const { needs, prices } = own
    // (the requirement that costs most is met, any other counts at its price)
    const c = needs.length ? prices.indexOf(Math.max(...prices)) : 0
    // (past a cap the slopes at one build promise far too much of others: by the look's own too)
    for (const by of [own, look])
      for (const gives of reads)
        for (const without of [undefined, taken])
          for (const { rows } of tradesOf(wearer, by, c, {
            apart: { gives, step: STEP },
            from: needs.length ? 0 : undefined,
            than,
            without,
          }))
            add(rows)
  }

  /** The best teams of these, each piece on one member: at most one holds another weapon than now */
  const together = (
    { arms: { kinds }, damage }: Stand,
    lists: readonly (readonly NearBuild[])[]
  ) => {
    const teams: FoundTeam[] = []
    const lossAt = (at: readonly number[]) =>
      at.reduce((sum, i, m) => sum + damage - lists[m][i].worth, 0)
    /** By each member's place in its list: the likeliest first */
    const left = new Heap<{ at: readonly number[]; loss: number }>(
      (a, b) => a.loss < b.loss
    )
    const first = lists.map(() => 0)
    left.push({ at: first, loss: lossAt(first) })
    const seen = new Set<string>()
    /** The team's formula with some weapons (none: there are too few of one) */
    const armed = new Map<string, Arms | undefined>()
    const armsWith = (held: readonly number[]) => {
      const key = held.join()
      if (!armed.has(key))
        armed.set(key, handOut(held) ? armsOf(held) : undefined)
      return armed.get(key)
    }
    for (let step = 0; step < STEPS && left.size; step++) {
      const { at, loss } = left.pop()!
      if (teams.length >= TEAMS || loss > damage * near) break
      const builds = at.map((i, m) => lists[m][i])
      const pieces = builds.flatMap(({ build }) => build)
      if (
        new Set(pieces).size === pieces.length &&
        builds.filter(({ kind }, m) => kind !== kinds[m]).length < 2
      ) {
        const arms = armsWith(builds.map(({ kind }) => kind))
        if (arms)
          teams.push(
            scoreOf(
              builds.map(({ build }) => build),
              arms
            )
          )
      }
      for (const [m, i] of at.entries()) {
        if (i + 1 >= lists[m].length) continue
        const next = at.map((k, n) => (n === m ? i + 1 : k))
        const key = next.join()
        if (seen.has(key)) continue
        seen.add(key)
        left.push({ at: next, loss: lossAt(next) })
      }
    }
    return teams
  }

  /** The teams like `stand`, by what each member could do there (`options`) */
  return (stand: Stand, options: readonly Options[]): FoundTeam[] => {
    if (!leans.length) return []
    const lists = options.map(({ home, kinds, pairs, plans }, m) => {
      const builds = new Map<string, NearBuild[]>()
      for (const option of [home, ...plans, ...kinds, ...pairs])
        if (option) buildsOf(stand, option, builds)
      const worn: NearBuild = {
        kind: stand.arms.kinds[m],
        build: stand.team[m],
        worth: stand.damage,
      }
      return [worn, ...[...builds.values()].flat()].sort(
        (x, y) => y.worth - x.worth
      )
    })
    return together(stand, lists)
  }
}

/** How close the replays that tell most about a team are, in shares of each stat's table */
const REACH = 0.13
/** What a team as far as that from every replay may do over what it is told, in log damage (`openIn`) */
const AWAY = 0.005

/** A team's amounts of what the play answers to, and its weapons (none: whichever) */
interface Place {
  amounts: readonly number[]
  kinds?: readonly number[]
}

/**
 * The order teams are replayed in: by what they are told, and what those near them did over that in
 * their own plays
 */
export function createReplayOrder(leans: readonly PlayLean[], samples = 1) {
  const away = openIn(AWAY, samples)
  const known: (Place & { over: number })[] = []
  return {
    /** Counts a replay: `over`, what it did over what it was told, in log damage */
    learn: (place: Place, over: number) => {
      known.push({ ...place, over })
    },
    /** What a team told `value` may do in its own play, in log damage */
    hopeOf: ({ amounts, kinds }: Place, value: number) => {
      let weights = 0
      let over = 0
      let nearest = 1
      for (const one of known) {
        let square = 0
        for (let i = 0; i < leans.length; i++)
          square += ((amounts[i] - one.amounts[i]) / REACH) ** 2
        if (kinds && one.kinds)
          for (let m = 0; m < kinds.length; m++)
            if (kinds[m] !== one.kinds[m]) square++
        const far = Math.sqrt(square)
        const weight = 1 / (1e-6 + far ** 3)
        weights += weight
        over += weight * one.over
        nearest = Math.min(nearest, far)
      }
      return Math.log(value) + (weights ? over / weights : 0) + away * nearest
    },
  }
}
