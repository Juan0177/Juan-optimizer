import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { teamOptArtValues } from './evaluate'
import type { PlayLean } from './playLeans'
import { amountIn, measureLeans, probesOf, spanOf } from './playLeans'
import type { Scored } from './searchProblem'
import { better, missOf } from './searchProblem'
import type { TeamSetup } from './teamSetup'
import type { TeamGearContext, TeamState } from './teamState'
import type { TeamWeapons } from './teamWeapons'
import type { WholeFormulas } from './wholeFormulas'
import { createWholeFormulas } from './wholeFormulas'

/** No piece in a slot */
export const NONE = -1
const SLOTS = allArtifactSlotKeys.length
/** What a climb chooses of a member: a piece in each slot, then the weapon */
const PLACES = SLOTS + 1
/** A stat's slope is taken over this share of the most a piece gives */
const STEP = 0.3
/** Pieces tried in a slot at each price of the requirements: the best of any set, and of those worn */
const WIDTH = 5
/** Prices of the requirements: the share of the damage worth giving up for all of a minimum */
const PRICES = [0, 0.3, 1, 3]
/** What a requirement missed costs each time a climb goes round, then it is met at any cost */
const ROUND_PRICES = [0.3, 1, 3, 10]
const MAX_ROUNDS = 20
/** Of the plays with random hits that a rotation is the average of, those that tell what a stat gains */
const SAMPLES = 8

/** Per member optimized, the piece in each slot (its place in `pieces`, or `NONE`) */
export type Team = readonly (readonly number[])[]
/** The weapons of the members optimized, and what they make of the team's formula */
export interface Arms extends WholeFormulas {
  /** The kind each holds (`TeamWeapons`) */
  kinds: readonly number[]
  /** The stats no choice of pieces changes: the weapons, and what the kept members wear */
  fixed: Float64Array
  /**
   * The requirements that count, by their place among the values, and which member's they are;
   * `energyOf`: whose Energy Recharge it is, which the team's weapons change what it asks for
   */
  needs: readonly {
    at: number
    min: number
    scale: number
    by: number
    energyOf?: CharacterKey
  }[]
  /** What the damage counts times */
  scale: number
}
export type FoundTeam = Scored & { team: Team; arms: Arms }

/** A score with what it misses counted at `price` */
const pricedAt = ({ value, miss }: Scored, price: number) =>
  miss > 0 ? value * Math.exp(-price * miss) : value

/** What a member's pieces are worth to the team, by the slopes of its damage at some team */
export interface MemberWeights {
  /** The prices its pieces are weighed at: only 0 when they move no requirement */
  prices: readonly number[]
  damage: Float64Array
  /** What each adds to the requirements */
  need: Float64Array
}

/**
 * The team's damage as one function of every optimized member's weapon and artifacts, played as with
 * the builds in `s`: any choice for all of them takes about a microsecond to score.
 */
export function createWholeTeam(
  {
    fixedArtsIn,
    formulasIn,
    formulasPlayed,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    playedWith,
    poolOf,
    requirementsFor,
    samplesIn,
    statsRead,
    weaponsIn,
  }: TeamSetup,
  s: TeamState,
  weapons: TeamWeapons,
  /** Called before each play of the team with more or less of a stat */
  onPlay?: () => void
) {
  /** Where each stat of a member (`member|stat`) and each weapon's variable is */
  const columns = new Map<string, number>()
  const columnOf = (name: string) => {
    let k = columns.get(name)
    if (k === undefined) columns.set(name, (k = columns.size))
    return k
  }
  const statsOn = (characterKey: CharacterKey, art: ICachedArtifact) => {
    const at: number[] = []
    const values: number[] = []
    for (const [stat, value] of Object.entries(
      teamOptArtValues(art, mainStatAssumptionLevel)
    )) {
      at.push(columnOf(`${characterKey}|${stat}`))
      values.push(value)
    }
    return { at, values }
  }
  // (the kept members' pieces: a part of the stats no choice changes)
  const keptStats: ReturnType<typeof statsOn>[] = []
  const kept = new Set<string>()
  const worn = fixedArtsIn(s)
  for (const member of members)
    if (!order.includes(member))
      for (const art of worn[member.characterKey] ?? []) {
        kept.add(art.id)
        keptStats.push(statsOn(member.characterKey, art))
      }

  const pieces: ICachedArtifact[] = []
  const place = new Map<string, number>()
  const own = order.map((member) => {
    const { characterKey } = member
    const rules = optConfigs[characterKey]?.artSetExclusion
    const pool = poolOf(member, kept)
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
      [...new Set<string>(pool.map((art) => art.setKey))].map((set) => [
        set,
        columnOf(`${characterKey}|${set}`),
      ])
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
      ruled: Object.values(rules ?? {}).some((rule) => rule?.length),
      rules,
    }
  })
  const mayWear = (m: number, i: number) => own[m].gives.has(i)
  const inRules = (m: number, build: readonly number[]) =>
    !own[m].ruled ||
    keepsSetRules(
      own[m].characterKey,
      build.flatMap((i) => (i >= 0 ? pieces[i] : []))
    )

  /** Whether a member has a full build within its set rules */
  const isDressed = (team: Team, m: number) =>
    !team[m].includes(NONE) && inRules(m, team[m])

  const keepsRules = (
    m: number,
    arts: readonly Pick<ICachedArtifact, 'setKey'>[]
  ) => keepsSetRules(own[m].characterKey, arts as ICachedArtifact[])

  let stats = new Float64Array(columns.size)
  let rest = new Float64Array(columns.size)
  const put = (m: number, i: number, times = 1) => {
    if (i < 0) return
    const { at, values } = own[m].gives.get(i)!
    for (let j = 0; j < at.length; j++) stats[at[j]] += times * values[j]
  }
  const wear = (team: Team, { fixed }: Pick<Arms, 'fixed'>) => {
    if (stats.length < columns.size) {
      stats = new Float64Array(columns.size)
      rest = new Float64Array(columns.size)
    }
    stats.fill(0, fixed.length)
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

  const { formulasOf, leanOn } = createWholeFormulas(
    columns,
    columnOf,
    own.map(({ steps }) => steps)
  )
  const weaponsNow = weaponsIn(s)
  type Held = typeof weaponsNow
  const heldWith = (kinds: readonly (number | undefined)[]): Held => ({
    ...weaponsNow,
    ...Object.fromEntries(
      own.flatMap(({ characterKey }, m) => {
        const weapon = weapons.weaponOf(kinds, m)
        return weapon ? [[characterKey, weapon]] : []
      })
    ),
  })
  /**
   * By member, the kinds the rotation is played the same with beside the team in `s`: one stands
   * for them all in every play (most weapons do not change it, and a play takes as long as 50
   * climbs)
   */
  const standIns = own.map(() => new Map<number, number>())
  const firstWith = own.map(() => new Map<unknown, Map<number, number>>())
  const standIn = (m: number, kind: number) => {
    let found = standIns[m].get(kind)
    if (found === undefined) {
      const { attacks, scale } = playedWith(
        heldWith(own.map((_, n) => (n === m ? kind : undefined)))
      )
      // (the same hits in less time are another play)
      let byScale = firstWith[m].get(attacks)
      if (!byScale) firstWith[m].set(attacks, (byScale = new Map()))
      found = byScale.get(scale) ?? kind
      byScale.set(scale, found)
      standIns[m].set(kind, found)
    }
    return found
  }
  const plays = new Map<string, ReturnType<typeof playedWith>>()
  const playOf = (kinds: readonly number[]) => {
    const played = kinds.map((kind, m) => standIn(m, kind))
    const key = played.join()
    let play = plays.get(key)
    if (!play) plays.set(key, (play = playedWith(heldWith(played))))
    return play
  }
  // (a kept member's requirement that the team in `s` misses counts for none)
  let missed: ReadonlySet<string> | undefined
  const armed = new Map<string, Arms | undefined>()
  /** The team's formula with these weapons on the members optimized (none: it has no such one) */
  const armsOf = (kinds: readonly number[]): Arms | undefined => {
    const key = kinds.join()
    if (armed.has(key)) return armed.get(key)
    const held = heldWith(kinds)
    const whole = (
      formulasPlayed(playOf(kinds), held) ?? formulasIn(held)
    )?.whole()
    let arms: Arms | undefined
    if (whole) {
      const { graph, requirements, scale } = whole
      const formulas = formulasOf(graph)
      const fixed = new Float64Array(columns.size)
      for (const name of whole.held) fixed[columnOf(name)] = 1
      for (const { at, values } of keptStats)
        for (const [j, k] of at.entries()) fixed[k] += values[j]
      const needs = requirements.map(({ characterKey, min, path }, i) => ({
        at: i + 1,
        min,
        scale: Math.max(Math.abs(min), 1),
        by: own.findIndex((m) => m.characterKey === characterKey),
        energyOf: path.at(-1) === 'enerRech_' ? characterKey : undefined,
        // (whose it is, when not a member's that is optimized)
        of: own.some((m) => m.characterKey === characterKey)
          ? undefined
          : `${characterKey}|${path.join('|')}`,
      }))
      arms = { ...formulas, kinds, fixed, scale, needs }
      if (!missed) {
        wear(from, arms)
        const values = arms.valuesAt(stats)
        missed = new Set(
          needs.flatMap(({ at, min, of }) =>
            of !== undefined && !(values[at] >= min) ? [of] : []
          )
        )
      }
      arms.needs = needs.filter(({ of }) => !of || !missed!.has(of))
    }
    armed.set(key, arms)
    return arms
  }
  /** What each requirement of `arms` asks for with these weapons on the members (no play is made) */
  const minsWith = (
    { kinds: now, needs }: Arms,
    kinds: readonly number[]
  ): readonly number[] => {
    const had = requirementsFor(heldWith(now)).needs
    const has = requirementsFor(heldWith(kinds)).needs
    return needs.map(({ energyOf, min }) =>
      energyOf ? min + ((has[energyOf] ?? 0) - (had[energyOf] ?? 0)) / 100 : min
    )
  }
  if (weapons.now)
    for (const [m, kind] of weapons.now.entries()) standIn(m, kind)
  const armsNow = weapons.now && armsOf(weapons.now)
  const armsAtStart =
    weapons.start === weapons.now
      ? armsNow
      : weapons.start && armsOf(weapons.start)
  if (!armsNow || !armsAtStart) return undefined
  let leans: readonly PlayLean[] = []
  if (!from.some((build) => build.includes(NONE))) {
    // (what the rotation itself gains by the builds, played with a little more of what it reads)
    const context = { builds: s.builds, weaponIds: s.weaponIds }
    wear(from, armsNow)
    const probes = probesOf(statsRead(weaponsNow, context), stats, (read) => {
      const column = columns.get(`${read.member}|${read.stat}`)
      const steps = own.find((m) => m.characterKey === read.member)?.steps
      const step = steps?.find(([k]) => k === column)?.[1]
      return column === undefined || !step
        ? undefined
        : { column, most: step / STEP }
    })
    // (a few tell it as well as all of them)
    const samples =
      samplesIn(weaponsNow, context) > SAMPLES ? SAMPLES : undefined
    const damageWith = (more?: TeamGearContext['more']) => {
      onPlay?.()
      const whole = formulasPlayed(
        playedWith(weaponsNow, { ...context, more, samples }),
        weaponsNow
      )?.whole()
      if (!whole) return 0
      const { valuesAt } = formulasOf(whole.graph)
      wear(from, armsNow)
      return valuesAt(stats)[0] * whole.scale
    }
    const now =
      samples && probes.length
        ? damageWith()
        : armsNow.valuesAt(stats)[0] * armsNow.scale
    leans = measureLeans(probes, (asked, times) => {
      const more: NonNullable<TeamGearContext['more']> = {}
      for (const { member, stat, step } of asked)
        more[member] = { ...more[member], [stat]: times * step }
      const damage = damageWith(more)
      return damage > 0 && now > 0 ? Math.log(damage / now) : 0
    })
    leanOn(leans)
  }
  const armsBy = new WeakMap<Arms, (readonly Arms[] | undefined)[]>()
  /** The other weapons `m` may hold, the rest of the team's as they are but for one in trade */
  const othersFor = (arms: Arms, m: number): readonly Arms[] => {
    let byMember = armsBy.get(arms)
    if (!byMember) armsBy.set(arms, (byMember = own.map(() => undefined)))
    return (byMember[m] ??= weapons.choices[m]
      .flatMap((kind) => weapons.withKind(arms.kinds, m, kind))
      .flatMap((kinds) => armsOf(kinds) ?? []))
  }

  const scored = ({ needs, scale, valuesAt }: Arms): Scored => {
    const values = valuesAt(stats)
    let miss = 0
    for (const { at, min } of needs) miss += missOf(values[at], min)
    return { value: values[0] * scale, miss }
  }
  const scoreOf = (team: Team, arms: Arms): FoundTeam => {
    wear(team, arms)
    return { team, arms, ...scored(arms) }
  }
  /** What a team has of each stat the play answers to (`leans`), in shares of its table */
  const amountsOf = ({ arms, team }: Pick<FoundTeam, 'team' | 'arms'>) => {
    wear(team, arms)
    return leans.map((lean) => amountIn(lean, stats) / spanOf(lean))
  }
  /** What the values `there` add to the requirements over `here` */
  const moreNeed = (
    { needs }: Arms,
    there: ArrayLike<number>,
    here: ArrayLike<number>
  ) => {
    let need = 0
    for (const { at, scale } of needs) need += (there[at] - here[at]) / scale
    return need
  }

  /** What each member's pieces are worth beside `team` */
  const weigh = ({
    team,
    arms,
  }: Pick<FoundTeam, 'team' | 'arms'>): MemberWeights[] => {
    const { valuesAt } = arms
    wear(team, arms)
    const here = Float64Array.from(valuesAt(stats))
    return own.map(({ gives, steps }) => {
      const slopes = new Map<number, readonly [number, number]>()
      let priced = false
      for (const [k, step] of steps) {
        const at = stats[k]
        stats[k] = at + step
        const there = valuesAt(stats)
        stats[k] = at
        const need = moreNeed(arms, there, here)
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
      return { prices: priced ? PRICES : [0], damage, need }
    })
  }

  /**
   * What each piece on each member adds to each requirement (in shares of it), and two pieces of a
   * set; `short`: what all of them together have to add
   */
  const needsBy = ({ team, arms }: Pick<FoundTeam, 'team' | 'arms'>) => {
    const { needs, valuesAt } = arms
    wear(team, arms)
    const here = Float64Array.from(valuesAt(stats))
    const short = needs.map(({ at, min, scale }) => (min - here[at]) / scale)
    /** What the requirements have more with `value` of a stat than with `less` of it */
    const between = (k: number, less: number, value: number) => {
      const was = stats[k]
      stats[k] = less
      const low = Float64Array.from(valuesAt(stats))
      stats[k] = value
      const high = valuesAt(stats)
      const more = needs.map(({ at, scale }) => (high[at] - low[at]) / scale)
      stats[k] = was
      return more
    }
    const members = own.map(({ gives: givesOf, setColumns, steps }, m) => {
      const slopes = new Map(
        steps.map(([k, step]) => [
          k,
          between(k, stats[k], stats[k] + step).map((x) => x / step),
        ])
      )
      const gives = new Map(
        [...givesOf].map(([i, { at, values }]) => [
          i,
          needs.map((_, d) =>
            at.reduce(
              (sum, k, j) => sum + (slopes.get(k)?.[d] ?? 0) * values[j],
              0
            )
          ),
        ])
      )
      const pairs = new Map<string, readonly number[]>()
      for (const [set, k] of setColumns) {
        const bonus = between(k, 0, 2)
        if (!bonus.some((x) => x > 1e-9)) continue
        pairs.set(set, bonus)
        if (stats[k] >= 2) for (const [d, x] of bonus.entries()) short[d] += x
      }
      for (const i of team[m])
        for (const [d, x] of (gives.get(i) ?? []).entries()) short[d] += x
      return { gives, pairs }
    })
    return { members, short: short.map((x) => Math.max(0, x)) }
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
      if (i < 0) continue
      const { setKey } = pieces[i]
      if (once.has(setKey)) sets.add(setKey)
      once.add(setKey)
    }
    return own[m].slots.map((slot) => {
      const list = new Set<number>()
      for (const price of weights.prices) {
        if (sets.size) addBest(slot, weights, price, sets, list)
        addBest(slot, weights, price, undefined, list)
      }
      return [...list]
    })
  }

  const swapped = (build: readonly number[], slot: number, i: number) =>
    build.map((was, at) => (at === slot ? i : was))
  /**
   * Gives each slot of each member in turn the piece the whole team gains most with, one a teammate
   * wears traded for its own, then each member its best weapon, until none gains: of the pieces
   * likeliest by what each stat is worth to the team at first
   */
  const climb = ({
    team: start,
    arms: armsAtStart,
  }: Pick<FoundTeam, 'team' | 'arms'>): FoundTeam => {
    let arms = armsAtStart
    const lists = weigh({ team: start, arms }).map((weights, m) =>
      likelyFor(m, start[m], weights)
    )
    const team = start.map((build) => [...build])
    const wearer = new Map<number, number>()
    for (const [m, build] of team.entries())
      for (const i of build) if (i >= 0) wearer.set(i, m)
    wear(team, arms)
    let now = scored(arms)
    const places = own.length * PLACES
    let still = 0
    for (let turn = 0; turn < MAX_ROUNDS * places && still < places; turn++) {
      const price = ROUND_PRICES[Math.floor(turn / places)]
      const m = Math.floor(turn / PLACES) % own.length
      const slot = turn % PLACES
      still++
      const wins = (tried: Scored, best: Scored) =>
        price
          ? pricedAt(tried, price) > pricedAt(best, price)
          : better(tried, best)
      if (slot === SLOTS) {
        const held = arms
        for (const other of othersFor(held, m)) {
          wear(team, other)
          const tried = scored(other)
          if (wins(tried, now)) {
            now = tried
            arms = other
          }
        }
        wear(team, arms)
        if (arms !== held || (price && now.miss > 0)) still = 0
        continue
      }
      const worn = team[m][slot]
      put(m, worn, -1)
      rest.set(stats)
      let best = now
      let pick = worn
      for (const i of lists[m][slot]) {
        if (i === worn) continue
        const n = wearer.get(i)
        if (n !== undefined && (worn < 0 || !mayWear(n, worn))) continue
        stats.set(rest)
        put(m, i)
        if (n !== undefined) {
          put(n, i, -1)
          put(n, worn)
        }
        const tried = scored(arms)
        if (
          wins(tried, best) &&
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
      wear(team, arms)
    }
    return { team, arms, ...now }
  }

  return {
    amountsOf,
    columns,
    armsAtStart,
    armsNow,
    armsOf,
    climb,
    from,
    isDressed,
    /** Whether the team's formula with these weapons is made */
    isArmed: (kinds: readonly number[]) => armed.has(kinds.join()),
    keepsRules,
    leans,
    minsWith,
    needsBy,
    own,
    pieces,
    scoreOf,
    weigh,
  }
}

export type WholeTeam = NonNullable<ReturnType<typeof createWholeTeam>>
