import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { teamOptWeaponCandidates } from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import { constant, dynRead, greaterEq, sum } from '@genshin-optimizer/gi/wr'
import { fastSearch } from './fastSearch'
import { nextBuilds, wearsSetsOf } from './nextBuilds'
import { likelyPool } from './prefilter'
import { createMemberFormulas } from './searchFormulas'
import type { SearchedBuilds } from './searchProblem'
import { answerOf } from './searchProblem'
import type { SessionRequest } from './session'
import {
  fourPieceSet,
  rulesOfPieces,
  wearablePairs,
  wearableSets,
} from './setRules'
import { searchedBuildsOf, searchProblemOf } from './solvePrepare'
import type {
  TeamOptOption,
  TeamOptPick,
  TeamOptSearchEffort,
  TeamOptSession,
  TeamOptSetChoice,
  TeamOptSetPair,
  TeamOptSetRanker,
  TeamOptSolveInput,
} from './solveTypes'
import { TeamOptCancelled, teamOptSetKey, UNPROVEN } from './solveTypes'
import { teamStats } from './teamFormulas'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { bySlot, copyState, teamOptPool } from './teamState'
import type { TeamSteps } from './teamSteps'

/** The most pairs of sets ranked: the best ones */
const MIXED_SET_RANKS = 3
/** The most builds ranked in the sets a member has: its own and the next ones */
const SAME_SET_RANKS = 6

/** The most teams with a pick kept: the ranked weapons of a team, and the picks its ranking plays */
const PICKED_KEPT = 256
const BACKGROUND: TeamOptSearchEffort = { background: true }

/** A set ranker for the searches that need the exact solver: made once one does */
type RankerSource = () => Promise<TeamOptSetRanker | undefined> | undefined
type WornSets = readonly Pick<ICachedArtifact, 'setKey'>[]

/** A result's member searches: its shortlists, mixed-set rankings and option rankings */
export function createSessionSearch(
  run: TeamSetup & TeamSteps,
  {
    database,
    found,
    solve: solveRaw,
    teamOpt,
  }: {
    database: SessionRequest['database']
    found: SessionRequest['found']
    solve: SessionRequest['solve']
    teamOpt: SessionRequest['teamOpt']
  }
) {
  const {
    allArts,
    artsIn,
    assign,
    currentIn,
    evaluateIn,
    fixedArtsIn,
    formulasIn,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    reoptimizeIn,
    solve,
    requirementsFor,
    teamLocations,
    weaponsIn,
  } = run

  const ranked = evaluateIn(found)
  const best = ranked?.total ?? Number.NaN
  const keyOf = (s: TeamState) =>
    JSON.stringify([s.builds, s.weaponIds, s.lockedPairs])
  const memberOf = (ck: CharacterKey) =>
    members.find((m) => m.characterKey === ck)
  /** The teams picks made (`s` with the pick, its teammates settled) */
  const picked = new Map<string, TeamState>()
  const pickKeyOf = (s: TeamState, ck: CharacterKey, pick: TeamOptPick) =>
    `${keyOf(s)}#${ck}#${pick.weaponId}#${teamOptSetKey(pick)}`
  const keepPicked = (key: string, team: TeamState) => {
    picked.set(key, team)
    if (picked.size > PICKED_KEPT) picked.delete(picked.keys().next().value!)
  }
  const othersIn = (ck: CharacterKey) =>
    members.filter((m) => m.characterKey !== ck && !m.isTc)
  // (the page between steps: a pick's work never holds it up; workers are already off-thread)
  const breathe =
    typeof document === 'undefined' ? () => Promise.resolve() : yieldTask
  const needsIn = (s: TeamState) => requirementsFor(weaponsIn(s)).needs
  /**
   * `team` (`ck`'s equipment changed from `before` by `pick`) with the teammates whose Energy
   * Recharge requirement that changes searched again, as a run does (Favonius' particles free
   * theirs, a weapon taken away raises it): each in turn, free to take `ck`'s pieces (swapped, as
   * equipping does), then `ck` again for its pick with what they left it
   */
  const settle = async (
    team: TeamState,
    before: TeamState,
    ck: CharacterKey,
    pick: TeamOptPick,
    cancelled: () => boolean,
    effort: TeamOptSearchEffort = { background: false }
  ) => {
    const was = needsIn(before)
    const now = needsIn(team)
    const changed = order.filter(
      (m) =>
        m.characterKey !== ck && was[m.characterKey] !== now[m.characterKey]
    )
    if (!changed.length || cancelled()) return team
    const unmetBefore = new Set(
      [...unmetIn(before)].map((key) => key as CharacterKey)
    )
    const member = memberOf(ck)
    try {
      const settled = await reoptimizeIn(
        copyState(team),
        changed,
        member ? [member] : [],
        unmetBefore,
        async () => {
          await breathe()
          if (cancelled()) throw new TeamOptCancelled()
        },
        effort
      )
      if (!settled || !member || cancelled()) return team
      const weapon = database.weapons.get(settled.weaponIds[ck] ?? '')
      const again =
        weapon && (await search(settled, member, weapon, pick, effort))
      if (again?.found) assign(settled, member, again.found.artifactIds)
      else if (pick.setPair) return team
      return settled
    } catch (e) {
      if (e instanceof TeamOptCancelled) return team
      throw e
    }
  }
  /** The teammates' Energy Recharge requirements in `team` that differ from the run's */
  const teammatesEr = (team: TeamState) => {
    const was = needsIn(found)
    const now = needsIn(team)
    return members.flatMap(({ characterKey: ck }) =>
      was[ck] !== undefined && now[ck] !== undefined && was[ck] !== now[ck]
        ? [{ characterKey: ck, from: was[ck]!, to: now[ck]! }]
        : []
    )
  }
  /** The artifacts the member may use in `s`: not its teammates' */
  const pools = new Map<
    CharacterKey,
    { key: string; arts: ICachedArtifact[] }
  >()
  const poolIn = (s: TeamState, member: TeamOptMember) => {
    const ck = member.characterKey
    const taken = othersIn(ck)
      .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
      .filter(notEmpty)
    const key = JSON.stringify(taken)
    const known = pools.get(ck)
    if (known?.key === key) return known.arts
    const arts = teamOptPool(
      allArts,
      member,
      optConfigs[ck]!,
      teamOpt,
      teamLocations,
      new Set(taken)
    )
    pools.set(ck, { key, arts })
    return arts
  }
  /** The weapons the member may take in `s` (its own, unless weapons are optimized) */
  const weaponsIn_ = (s: TeamState, member: TeamOptMember) => {
    const own = database.weapons.get(
      s.weaponIds[member.characterKey] ?? member.weaponId
    )
    return teamOpt.optimizeWeapons
      ? teamOptWeaponCandidates(
          database,
          member,
          own?.id ?? member.weaponId,
          teamOpt,
          teamLocations,
          new Set(
            othersIn(member.characterKey)
              .map((m) => s.weaponIds[m.characterKey])
              .filter(notEmpty)
          ),
          s.weaponIds
        )
      : own
        ? [own]
        : []
  }
  const equippedIds = (s: TeamState, ck: CharacterKey) =>
    new Set<string | undefined>(Object.values(s.builds[ck] ?? {}))
  // (per state, member and weapon: the pieces likely to matter for its build, any set)
  const kept = new Map<string, Promise<ICachedArtifact[]>>()
  const searchInput = (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    effort: TeamOptSearchEffort
  ) => {
    const ck = member.characterKey
    const optConfig = optConfigs[ck]
    const problem = problemIn(s, ck, weapon)
    if (!problem || !optConfig) return undefined
    const pool = poolIn(s, member)
    const input: TeamOptSolveInput = {
      characterKey: ck,
      ...effort,
      arts: pool,
      objective: problem.objective,
      constraints: problem.constraints,
      exclusion: optConfig.artSetExclusion,
      mainStatAssumptionLevel,
    }
    return { problem, input }
  }
  /** `problem` for the builds that `wears` takes */
  const wearing = <T extends Pick<SearchedBuilds, 'rules'>>(
    problem: T,
    wears: (build: WornSets) => boolean
  ): T => ({
    ...problem,
    rules: (setKeys: readonly string[]) => {
      const isWorn = rulesOfPieces(wears)(setKeys)
      const keeps = problem.rules?.(setKeys)
      return (sets: ArrayLike<number>) =>
        isWorn(sets) && (!keeps || keeps(sets))
    },
  })
  const formulasFor = createMemberFormulas()
  /** A better build with the set bonuses a member has in `s`, the best one (none: it has it) */
  const betterAround = async (s: TeamState, member: TeamOptMember) => {
    const ck = member.characterKey
    const optConfig = optConfigs[ck]
    const whole = formulasIn(weaponsIn(s))?.whole()
    if (!whole || !optConfig) return undefined
    const around: ICachedArtifact[] = artsIn(s, ck)
    const others = teamStats(fixedArtsIn(s, ck), mainStatAssumptionLevel)
    const problem = {
      ...searchedBuildsOf({
        arts: poolIn(s, member),
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      }),
      formulas: formulasFor(whole, ck, others),
      around,
    }
    const best = await fastSearch(
      wearing(problem, wearsSetsOf(around)),
      undefined,
      true
    )
    return best?.arts.some((art) => !around.includes(art))
      ? answerOf(best)
      : undefined
  }
  /**
   * The best build of each of the best `count` choices of sets (`choiceOf` a build, if it is one),
   * over every piece, in one search
   */
  const bestOfEach = async <T>(
    input: TeamOptSolveInput,
    choiceOf: (build: WornSets) => T | undefined,
    count: number
  ) => {
    const problem = wearing(
      searchProblemOf(input),
      (build) => choiceOf(build) !== undefined
    )
    // (of a single one, the others would be builds seen on the way)
    const best = count
      ? await fastSearch(problem, undefined, true, Math.max(count, 2))
      : undefined
    return new Map(
      (best?.others ?? [])
        .filter(({ feasible }) => feasible)
        .map((build) => [choiceOf(build.arts)!, answerOf(build)])
    )
  }
  const shortlist = (key: string, input: TeamOptSolveInput) => {
    let keeping = kept.get(key)
    if (!keeping) {
      keeping = likelyPool(searchProblemOf(input))
      kept.set(key, keeping)
      if (kept.size > 32) kept.delete(kept.keys().next().value!)
      keeping.catch(() => {
        if (kept.get(key) === keeping) kept.delete(key)
      })
    }
    return keeping
  }
  /**
   * The member's best build, of a choice's sets if it has any. A set no build of which seems to
   * meet the requirements: where that isn't certain, the exact search has the last word, over its
   * pieces and those likely to matter in the other slots.
   */
  const search = async (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    { set, setPair }: TeamOptSetChoice,
    effort: TeamOptSearchEffort = { background: false },
    rankerOf?: RankerSource
  ) => {
    const base = searchInput(s, member, weapon, effort)
    if (!base) return undefined
    const { problem, input } = base
    if (!set && !setPair) return { problem, found: await solve(input) }
    const required = setPair ?? [set!]
    const min = setPair ? 2 : 4
    const setArts = input.arts.filter((art) => required.includes(art.setKey))
    const slots = required.map(
      (key) =>
        new Set(setArts.filter((a) => a.setKey === key).map((a) => a.slotKey))
    )
    if (
      slots.some((s) => s.size < min) ||
      new Set(slots.flatMap((s) => [...s])).size < 4
    )
      return { problem, found: undefined }
    const near = await fastSearch(
      { ...searchProblemOf(input), sets: required },
      undefined,
      true
    )
    if (near?.feasible) return { problem, found: answerOf(near) }
    if (near?.impossible) return { problem, found: undefined }
    const ck = member.characterKey
    const key = `${keyOf(s)}#${ck}#${weapon.id}`
    const equipped = setPair ? equippedIds(s, ck) : undefined
    // If a set has exactly as many slots as it needs, reserve each of them.
    const arts = [
      ...new Set([
        ...(await shortlist(key, input)),
        ...setArts,
        ...input.arts.filter((art) => equipped?.has(art.id)),
      ]),
    ].filter((art) =>
      slots.every(
        (s, i) =>
          s.size > min || !s.has(art.slotKey) || art.setKey === required[i]
      )
    )
    const ranker = await rankerOf?.()
    if (ranker) {
      const fast = await ranker.solveSet(arts, required, min)
      if (fast !== 'fallback') return { problem, found: fast }
    }
    const found = await solve({
      ...input,
      arts,
      constraints: [
        ...problem.constraints,
        ...required.map((key) => ({ value: dynRead(key), min })),
      ],
    })
    return { problem, found }
  }
  const unmetIn = (s: TeamState) =>
    new Set(
      Object.entries(evaluateIn(s)?.unmet ?? {})
        .filter(([, unmet]) => unmet?.length)
        .map(([key]) => key)
    )
  const optionOf = (
    unmetNow: ReadonlySet<string>,
    weapon: ICachedWeapon,
    searched: Awaited<ReturnType<typeof search>>,
    choice: TeamOptSetChoice = {}
  ): TeamOptOption | undefined =>
    searched && {
      weaponId: weapon.id,
      ...(searched.found && {
        artifactIds: bySlot(database, searched.found.artifactIds),
      }),
      value: searched.found?.value ?? Number.NaN,
      ...choice,
      ...([...searched.problem.unmetOthers].some(
        (key) => !unmetNow.has(key)
      ) && { unmet: true as const }),
    }
  const byValue = (a: TeamOptOption, b: TeamOptOption) =>
    (Number.isNaN(b.value) ? Number.NEGATIVE_INFINITY : b.value) -
    (Number.isNaN(a.value) ? Number.NEGATIVE_INFINITY : a.value)
  /**
   * The best build of the pieces likely to matter with the bonuses of two sets, not of a pair in
   * `forbidPairs`: the exact search's, where the fast one has nothing to follow or finds none
   */
  const shortlistedPair = async (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    input: TeamOptSolveInput,
    forbidPairs: readonly TeamOptSetPair[],
    rankerOf: RankerSource
  ): Promise<ICachedArtifact[] | undefined> => {
    const ck = member.characterKey
    const equipped = equippedIds(s, ck)
    const likely = new Set(
      await shortlist(`${keyOf(s)}#${ck}#${weapon.id}`, input)
    )
    const some = input.arts.filter(
      (art) => likely.has(art) || equipped.has(art.id)
    )
    const somePairs = wearablePairs(some, input.exclusion)
    const useShortlist = somePairs.length > 0
    const arts = useShortlist ? some : input.arts
    const pairs = useShortlist
      ? somePairs
      : wearablePairs(input.arts, input.exclusion)
    const ranker = await rankerOf()
    const fast = ranker
      ? await ranker.solveMixed(arts, forbidPairs)
      : 'fallback'
    const hasBonus = (key: ArtifactSetKey) =>
      greaterEq(dynRead(key), constant(2), constant(1))
    const found =
      fast !== 'fallback'
        ? fast
        : await solve({
            ...input,
            arts,
            constraints: [
              ...input.constraints,
              {
                value: sum(...[...new Set(pairs.flat())].map(hasBonus)),
                min: 2,
              },
              ...forbidPairs.map((pair) => ({
                value: greaterEq(
                  constant(1),
                  sum(...pair.map(hasBonus)),
                  constant(1)
                ),
                min: 1,
              })),
            ],
          })
    return found?.artifactIds
      .map((id) => database.arts.get(id))
      .filter(notEmpty)
  }
  const rankMixedSets = async (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    unmetNow: ReadonlySet<string>,
    cancelled: () => boolean,
    rankerOf: RankerSource
  ): Promise<TeamOptOption[]> => {
    const base = searchInput(s, member, weapon, BACKGROUND)
    if (!base || base.input.exclusion.twoTwo?.length || cancelled()) return []
    const { input, problem } = base
    const pairs = new Map(
      wearablePairs(input.arts, input.exclusion).map((pair) => [
        pair.join(),
        pair,
      ])
    )
    /** The two sets a build wears */
    const pairOf = (build: WornSets) => {
      const keys = build.map((art) => art.setKey)
      const worn = [...new Set(keys)].filter(
        (key) => keys.indexOf(key) !== keys.lastIndexOf(key)
      )
      return pairs.get(worn.sort().join())
    }
    const count = Math.min(pairs.size, MIXED_SET_RANKS)
    const ranked: TeamOptOption[] = []
    const add = (
      setPair: TeamOptSetPair,
      searched: Awaited<ReturnType<typeof search>>
    ) => {
      const option = optionOf(unmetNow, weapon, searched, { setPair })
      if (option?.artifactIds) ranked.push(option)
    }
    const best = await bestOfEach(input, pairOf, count)
    for (const [pair, found] of best) add(pair, { problem, found })
    const known = [...best.keys()]
    while (known.length < count) {
      await breathe()
      if (cancelled()) break
      const build = await shortlistedPair(
        s,
        member,
        weapon,
        input,
        known,
        rankerOf
      )
      const pair = build && pairOf(build)
      if (!pair || cancelled()) break
      add(
        pair,
        await search(s, member, weapon, { setPair: pair }, BACKGROUND, rankerOf)
      )
      known.push(pair)
    }
    return ranked
  }
  /** The best builds in the sets the member has in `s`, with `weapon` */
  const rankSameSets = async (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    unmetNow: ReadonlySet<string>
  ): Promise<TeamOptOption[]> => {
    const base = searchInput(s, member, weapon, BACKGROUND)
    if (!base) return []
    const own = artsIn(s, member.characterKey)
    const builds = await nextBuilds(
      wearing(searchProblemOf(base.input), wearsSetsOf(own)),
      own,
      SAME_SET_RANKS
    )
    return builds.flatMap(
      (build) =>
        optionOf(unmetNow, weapon, {
          problem: base.problem,
          found: answerOf(build),
        }) ?? []
    )
  }
  const rankings: TeamOptSession['rankings'] = async (
    s,
    ck,
    pick,
    cancelled = () => false,
    scope
  ) => {
    const member = memberOf(ck)
    const optConfig = optConfigs[ck]
    const weapon = database.weapons.get(pick.weaponId)
    if (!member || !optConfig || !weapon) return undefined
    const unmetNow = unmetIn(s)
    const baseNeeds = needsIn(s)
    const weaponCandidates = scope === 'sets' ? [] : weaponsIn_(s, member)
    const changesTeamEr = (w: ICachedWeapon) => {
      const nextNeeds = requirementsFor(weaponsIn(s, ck, w)).needs
      return order.some(
        (m) =>
          m.characterKey !== ck &&
          baseNeeds[m.characterKey] !== nextNeeds[m.characterKey]
      )
    }
    const rankWeapon = async (
      w: ICachedWeapon,
      needsSettle: boolean
    ): Promise<TeamOptOption | undefined> => {
      if (cancelled()) return undefined
      let searched = await search(s, member, w, pick, UNPROVEN)
      if (searched && w.id === weapon.id) {
        // (less than the member's build is worth now: a proof has the last word)
        const { ok, value } = currentIn(s, ck, searched.problem)
        if (ok && !((searched.found?.value ?? 0) >= value * (1 - 1e-9)))
          searched = await search(s, member, w, pick, BACKGROUND)
      }
      const option = optionOf(unmetNow, w, searched)
      if (!option) return undefined
      const own = { ...pick, weaponId: w.id }
      // (a weapon that changes a teammate's ER requirement: worth the team with that teammate's
      // artifacts searched again, as the run and the KQM tab count it)
      if (searched?.found) {
        const team = copyState(s)
        team.builds[ck] = bySlot(database, searched.found.artifactIds)
        team.weaponIds[ck] = w.id
        const settled = needsSettle
          ? await settle(team, s, ck, own, cancelled, UNPROVEN)
          : team
        if (!cancelled() && !pick.setPair)
          keepPicked(pickKeyOf(s, ck, own), settled)
        if (settled !== team) {
          const ev = evaluateIn(settled)
          if (ev) {
            option.value = ev.total
            const unmet = Object.entries(ev.unmet).some(
              ([key, list]) => list?.length && !unmetNow.has(key)
            )
            if (unmet) option.unmet = true
            else delete option.unmet
          }
        }
      }
      return option
    }
    const weapons: TeamOptOption[] = []
    for (const w of weaponCandidates) {
      await breathe()
      if (cancelled()) return undefined
      const option = await rankWeapon(w, changesTeamEr(w))
      if (option) weapons.push(option)
    }
    if (cancelled()) return undefined
    if (scope === 'weapons')
      return { best, weapons: weapons.sort(byValue), sets: [] }
    const sets: TeamOptOption[] = []
    const base = searchInput(s, member, weapon, BACKGROUND)
    let making: ReturnType<RankerSource>
    const rankerOf = () => {
      making ??= base && solveRaw.createSetRanker?.(base.input)
      return making
    }
    try {
      const wearable = wearableSets(
        poolIn(s, member),
        optConfig.artSetExclusion
      )
      const near =
        base && (await bestOfEach(base.input, fourPieceSet, wearable.length))
      for (const set of wearable) {
        await breathe()
        if (cancelled()) return undefined
        const choice = { set }
        const found = near?.get(set)
        const searched =
          base && found
            ? { problem: base.problem, found }
            : await search(s, member, weapon, choice, BACKGROUND, rankerOf)
        // Keep an eligible set visible even if its builds miss a requirement.
        const option = optionOf(unmetNow, weapon, searched, choice)
        if (option) sets.push(option)
      }
      sets.push(
        ...(await rankMixedSets(
          s,
          member,
          weapon,
          unmetNow,
          cancelled,
          rankerOf
        ))
      )
    } finally {
      ;(await making)?.destroy()
    }
    if (cancelled()) return undefined
    const sameSets = await rankSameSets(s, member, weapon, unmetNow)
    if (cancelled()) return undefined
    return {
      best,
      weapons: weapons.sort(byValue),
      sets: sets.sort(byValue),
      sameSets,
    }
  }

  return {
    best,
    betterAround,
    breathe,
    keyOf,
    keepPicked,
    memberOf,
    needsIn,
    picked,
    pickKeyOf,
    poolIn,
    ranked,
    rankings,
    search,
    settle,
    teammatesEr,
  }
}

export type SessionSearch = ReturnType<typeof createSessionSearch>
