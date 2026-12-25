import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL } from '@genshin-optimizer/gi/solver'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import type { KqmRunProblems } from './kqmRunProblems'
import { requiredRecharge } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling } from './kqmRunSettling'
import {
  ENERGY_CASCADE_WEAPONS,
  ENERGY_PAIR_OPTIONS,
  ENERGY_PAIR_WEAPONS,
  HANDOFF_WEAPONS,
  TEAM_RELIEF_WEAPONS,
} from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import type { KqmBuild, KqmWeapon } from './kqmTypes'

/** A build a member's own step missed, with the teammates' builds that go with it */
export type Missed = {
  ck: CharacterKey
  build: KqmBuild
  gain: number
  team?: Partial<Record<CharacterKey, KqmBuild>>
}

/**
 * The missed build that gains most (`gainOver`), the first one on a tie: searches finish in any
 * order, so they are judged in the order they started
 */
export const bestMissed = (found: readonly (Missed | undefined)[]) =>
  found.reduce<Missed | undefined>(
    (best, m) => (m && (!best || m.gain > best.gain) ? m : best),
    undefined
  )

const weaponId = (w: KqmWeapon) => `${w.key}@${w.refinement}`

const isErSubstat = (key: WeaponKey) =>
  getWeaponStat(key)?.subStat?.type === 'enerRech_'

export const isEnergyRelevant = (key: WeaponKey) =>
  isCalcEnergyWeapon(key) ||
  isFavonius(key) ||
  isSacrificialWeapon(key) ||
  isErSubstat(key)

/** A weapon's kind of Energy help: a short teammate tries the best of each kind first */
export const energyBucket = (key: WeaponKey) =>
  isFavonius(key)
    ? 'fav'
    : isSacrificialWeapon(key)
      ? 'sac'
      : isCalcEnergyWeapon(key)
        ? 'calc'
        : 'er'

/**
 * Two-member Energy and weapon hand-over moves: Favonius CRIT-feedback settling, Favonius and
 * Sacrificial hand-offs, and bounded teammate Energy-weapon moves for ER-unmet ranked options
 */
export function createKqmRunEnergyMoves(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  { effort, rankings, searchArtifacts }: KqmRunSearches,
  {
    ownErShort,
    settleFavDeficits,
    settleMember,
    settleMemberOrSets,
    shortErMembers,
    teamScore,
  }: KqmRunSettling,
  {
    isLost,
  }: {
    isLost: (
      ck: CharacterKey,
      build: KqmBuild,
      team?: Partial<Record<CharacterKey, KqmBuild>>
    ) => boolean
  }
) {
  const { optimized } = runSettings
  const { builds, filtersFor, weaponsFor } = runProblems

  const sacSignature = (state: Partial<Record<CharacterKey, KqmBuild>>) =>
    optimized
      .map(({ characterKey: ck }) => {
        const w = state[ck]?.weapon
        return w && isSacrificialWeapon(w.key) ? weaponId(w) : ''
      })
      .join('|')

  /**
   * A weapon handed over: `to` takes `given` (its build with the weapon), `from` takes `weapon`,
   * and everyone else's artifacts are settled for the Energy Recharge that moves
   */
  const playHandOver = async (
    from: CharacterKey,
    to: CharacterKey,
    given: KqmBuild,
    weapon: KqmWeapon
  ) => {
    const next = { ...builds, [to]: given }
    const [mine] = await searchArtifacts(from, weapon, next)
    if (!mine) return undefined
    next[from] = mine.build
    let last: CharacterKey = from
    for (const { characterKey: j } of optimized) {
      if (j === from) continue
      const settled = await settleMember(j, next, true)
      if (settled) {
        next[j] = settled.build
        last = j
      }
    }
    const score = await settleFavDeficits(next, last)
    if (!score) return undefined
    const team: Partial<Record<CharacterKey, KqmBuild>> = {}
    for (const { characterKey: j } of optimized)
      if (j !== from) team[j] = next[j]!
    return { build: next[from]!, team, score }
  }

  /**
   * Two members' weapons changed together: both in place before either searches (else one meets
   * the other's old ER target); teammates whose ER target did not move are not searched again
   */
  const playPairMove = async (
    from: CharacterKey,
    fromWeapon: KqmWeapon,
    to: CharacterKey,
    toWeapon: KqmWeapon
  ) => {
    const next: Partial<Record<CharacterKey, KqmBuild>> = {
      ...builds,
      [from]: { ...builds[from]!, weapon: fromWeapon },
      [to]: { ...builds[to]!, weapon: toWeapon },
    }
    const toSettled = await settleMemberOrSets(to, next)
    if (!toSettled) return undefined
    next[to] = toSettled.build
    // (only Favonius on `from` can still lift `to`'s own ER)
    if (!isFavonius(fromWeapon.key) && ownErShort(to, toSettled))
      return undefined
    const fromSettled = await settleMemberOrSets(from, next)
    if (!fromSettled) return undefined
    next[from] = fromSettled.build
    let last: CharacterKey = from
    const sameSac = sacSignature(next) === sacSignature(builds)
    const beforeFilters = sameSac ? filtersFor(builds) : undefined
    const afterFilters = sameSac ? filtersFor(next) : undefined
    for (const { characterKey: j } of optimized) {
      if (j === from || j === to) continue
      if (
        beforeFilters &&
        afterFilters &&
        JSON.stringify(beforeFilters[j]) === JSON.stringify(afterFilters[j])
      )
        continue
      const settled = await settleMemberOrSets(j, next)
      if (settled) {
        next[j] = settled.build
        last = j
      }
    }
    const score = await settleFavDeficits(next, last)
    if (!score) return undefined
    const team: Partial<Record<CharacterKey, KqmBuild>> = {}
    for (const { characterKey: j } of optimized)
      if (j !== from) team[j] = next[j]!
    return { build: next[from]!, team, score, next, last }
  }

  /** A member's best ranked weapons other than `excluded` that it may take, for a hand-over */
  const otherWeapons = (
    from: CharacterKey,
    excluded: (key: WeaponKey, unmet: boolean) => boolean,
    limit = HANDOFF_WEAPONS
  ) => {
    const allowed = weaponsFor(from, builds)
    return [
      ...new Map(
        [...(rankings[from]?.weapons ?? [])]
          .sort((a, b) => b.total - a.total)
          .filter(
            (o) =>
              !o.compare &&
              !excluded(o.weapon.key, !!o.unmet) &&
              allowed.some((w) => w.key === o.weapon.key)
          )
          .map((o) => [weaponId(o.weapon), o.weapon])
      ).values(),
    ].slice(0, limit)
  }

  /** `weapons` in `ck`'s ranking order (its best team total each), unranked last */
  const byRanking = (ck: CharacterKey, weapons: readonly KqmWeapon[]) => {
    const totals = new Map<string, number>()
    for (const o of rankings[ck]?.weapons ?? []) {
      const id = weaponId(o.weapon)
      const prev = totals.get(id)
      if (!o.compare && (prev === undefined || o.total > prev))
        totals.set(id, o.total)
    }
    const total = (w: KqmWeapon) =>
      totals.get(weaponId(w)) ?? Number.NEGATIVE_INFINITY
    return [...weapons].sort((a, b) => total(b) - total(a))
  }

  /** `to`'s best Energy-relevant weapons other than its own, the best of each kind first */
  const energyWeaponsFor = (
    to: CharacterKey,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    cap: number
  ): KqmWeapon[] => {
    const held = state[to]?.weapon
    const allowed = weaponsFor(to, state).filter(
      (w) =>
        isEnergyRelevant(w.key) &&
        (!held || w.key !== held.key || w.refinement !== held.refinement)
    )
    if (!allowed.length) return []
    const ranked = byRanking(to, allowed)
    const picked: KqmWeapon[] = []
    const seenBuckets = new Set<string>()
    for (const w of ranked) {
      if (picked.length >= cap) break
      const b = energyBucket(w.key)
      if (seenBuckets.has(b)) continue
      seenBuckets.add(b)
      picked.push(w)
    }
    for (const w of ranked) {
      if (picked.length >= cap) break
      if (!picked.some((p) => weaponId(p) === weaponId(w))) picked.push(w)
    }
    return picked
  }

  /** Team-energy weapons for `to` that can relieve `from`'s own ER shortfall */
  const teamReliefWeaponsFor = (
    from: CharacterKey,
    to: CharacterKey,
    state: Partial<Record<CharacterKey, KqmBuild>>
  ): KqmWeapon[] => {
    const erOf = (s: Partial<Record<CharacterKey, KqmBuild>>) =>
      requiredRecharge(filtersFor(s)[from])
    const baseEr = erOf(state)
    const held = state[to]?.weapon
    const allowed = weaponsFor(to, state).filter(
      (w) =>
        (!held || w.key !== held.key || w.refinement !== held.refinement) &&
        (isFavonius(w.key) ||
          isSacrificialWeapon(w.key) ||
          (isCalcEnergyWeapon(w.key) &&
            erOf({ ...state, [to]: { ...state[to]!, weapon: w } }) <
              baseEr - 0.5))
    )
    return byRanking(to, allowed).slice(0, TEAM_RELIEF_WEAPONS)
  }

  type PairSearch = () => Promise<Missed | undefined>

  const searchPairs = async (tasks: PairSearch[]) =>
    bestMissed(await runBounded(tasks, ADOPTION_CONCURRENCY))

  const tryPair = async (
    current: Score,
    from: CharacterKey,
    weapon: KqmWeapon,
    to: CharacterKey,
    toWeapon: KqmWeapon,
    shortTeammates: readonly CharacterKey[] = []
  ) => {
    await runSettings.tick()
    const move = await playPairMove(from, weapon, to, toWeapon)
    if (!move) return undefined
    let best: Missed | undefined
    const consider = (build: KqmBuild, team: Missed['team'], score: Score) => {
      if (!better(score, current) || isLost(from, build, team)) return
      const gain = gainOver(score, current)
      if (!best || gain > best.gain) best = { ck: from, build, gain, team }
    }
    consider(move.build, move.team, move.score)
    if (move.score.deficit <= DEFICIT_TOL || shortTeammates.length < 2)
      return best

    const remaining = await shortErMembers(move.next, move.last)
    const nextShort = remaining.find(
      (k) => k !== from && k !== to && shortTeammates.includes(k)
    )
    if (!nextShort || remaining.includes(to)) return best
    for (const w2 of energyWeaponsFor(
      nextShort,
      move.next,
      ENERGY_CASCADE_WEAPONS
    )) {
      const cascade = {
        ...move.next,
        [nextShort]: { ...move.next[nextShort]!, weapon: w2 },
      }
      const settled = await settleMemberOrSets(nextShort, cascade)
      if (!settled) continue
      cascade[nextShort] = settled.build
      const score = await settleFavDeficits(cascade, nextShort)
      if (!score) continue
      const team: Partial<Record<CharacterKey, KqmBuild>> = {}
      for (const { characterKey: j } of optimized)
        if (j !== from) team[j] = cascade[j]!
      consider(cascade[from]!, team, score)
    }
    return best
  }

  /**
   * A ranked weapon unmet only on teammates' ER, taken with a short teammate's best Energy
   * weapons (then a second short teammate's): moves one member at a time never reach it
   */
  const missedEnergyPair = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const tasks: PairSearch[] = []
    const seenPairs = new Set<string>()
    const { settling } = effort
    const optionCap = settling ? 1 : ENERGY_PAIR_OPTIONS
    const weaponCap = settling ? 3 : ENERGY_PAIR_WEAPONS

    for (const { characterKey: from } of optimized) {
      const allowed = weaponsFor(from, builds)
      const unmetEr = [
        ...new Map(
          [...(rankings[from]?.weapons ?? [])]
            .filter(
              (o) =>
                !o.compare &&
                o.unmet &&
                (current.deficit > DEFICIT_TOL ||
                  o.total > current.total * (1 + 1e-9)) &&
                allowed.some((w) => w.key === o.weapon.key) &&
                !!o.shortfalls?.length &&
                o.shortfalls.every((s) => s.path.at(-1) === 'enerRech_')
            )
            .sort((a, b) => b.total - a.total)
            .map((o) => [weaponId(o.weapon), o])
        ).values(),
      ].slice(0, optionCap)

      let triedSelfShort = false
      for (const opt of unmetEr) {
        const shortTeammates = [
          ...new Set(
            opt
              .shortfalls!.map((s) => s.characterKey)
              .filter((k): k is CharacterKey => !!k && k !== from)
          ),
        ]
        const selfShort = opt.shortfalls!.some((s) => s.characterKey === from)
        const withFrom = {
          ...builds,
          [from]: { ...builds[from]!, weapon: opt.weapon },
        }

        if (shortTeammates.length > 0 && !selfShort) {
          for (const to of shortTeammates) {
            for (const toWeapon of energyWeaponsFor(to, withFrom, weaponCap)) {
              const pairKey = `${from}=${weaponId(opt.weapon)}|${to}=${weaponId(toWeapon)}`
              if (seenPairs.has(pairKey)) continue
              seenPairs.add(pairKey)
              tasks.push(() =>
                tryPair(current, from, opt.weapon, to, toWeapon, shortTeammates)
              )
            }
          }
        } else if (
          !settling &&
          selfShort &&
          !shortTeammates.length &&
          !triedSelfShort
        ) {
          triedSelfShort = true
          for (const { characterKey: to } of optimized) {
            if (to === from) continue
            const held = builds[to]!.weapon.key
            if (isFavonius(held) || isSacrificialWeapon(held)) continue
            for (const toWeapon of teamReliefWeaponsFor(from, to, withFrom)) {
              const pairKey = `${from}=${weaponId(opt.weapon)}|${to}=${weaponId(toWeapon)}`
              if (seenPairs.has(pairKey)) continue
              seenPairs.add(pairKey)
              tasks.push(() => tryPair(current, from, opt.weapon, to, toWeapon))
            }
          }
        }
      }
    }
    return searchPairs(tasks)
  }

  /**
   * A Favonius or Sacrificial weapon handed to a teammate (once settled, Favonius stands in for a
   * Sacrificial the teammate can't hold), the holder taking one of its best other weapons
   */
  const missedFavonius = async (): Promise<Missed | undefined> => {
    const current = await teamScore(builds)
    if (!current) return undefined
    const tasks: PairSearch[] = []
    for (const { characterKey: from } of optimized) {
      const held = builds[from]!.weapon.key
      const fav = isFavonius(held)
      const sac = isSacrificialWeapon(held)
      if (!fav && !sac) continue
      const others = otherWeapons(
        from,
        fav ? isFavonius : isSacrificialWeapon,
        HANDOFF_WEAPONS
      )
      if (!others.length) continue
      for (const { characterKey: to } of optimized) {
        if (to === from) continue
        const theirs = builds[to]!.weapon.key
        const allowedTo = weaponsFor(to, builds)
        const handWeapons: KqmWeapon[] = []
        if (fav && !isFavonius(theirs)) {
          const w = allowedTo.find((x) => isFavonius(x.key))
          if (w) handWeapons.push(w)
        }
        if (sac && !isSacrificialWeapon(theirs)) {
          const w = allowedTo.find((x) => isSacrificialWeapon(x.key))
          if (w) handWeapons.push(w)
          else if (!effort.settling && !isFavonius(theirs)) {
            const fw = allowedTo.find((x) => isFavonius(x.key))
            if (fw) handWeapons.push(fw)
          }
        }
        for (const toWeapon of handWeapons) {
          for (const weapon of others) {
            tasks.push(() => tryPair(current, from, weapon, to, toWeapon))
          }
        }
      }
    }
    return searchPairs(tasks)
  }

  return {
    missedEnergyPair,
    missedFavonius,
    otherWeapons,
    playHandOver,
  }
}

export type KqmRunEnergyMoves = ReturnType<typeof createKqmRunEnergyMoves>
