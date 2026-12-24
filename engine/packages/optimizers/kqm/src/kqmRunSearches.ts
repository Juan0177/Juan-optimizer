import { isFavonius } from '@genshin-optimizer/engine/energy'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { playsAs } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  KqmMains,
  KqmSetSearch,
  KqmSets,
  KqmSetTask,
} from '@genshin-optimizer/gi/solver'
import {
  compareScores,
  DEFICIT_TOL,
  distinctMains,
  KqmSearchCancelled,
  kqmFourStarPieces,
  queueKqmSetTasks,
  scoreOf,
  searchSet,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import { kqmMainValues, kqmSetsId, kqmValues, pref } from './kqmArtifacts'
import type { KqmBuildSettings } from './kqmBuild'
import { createKqmBuilder } from './kqmBuild'
import type { PlayCandidates, Roughly } from './kqmOwnPlays'
import { createOwnPlays, hasCandidates } from './kqmOwnPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import { requiredRecharge } from './kqmRunProblems'
import { createKqmRunProgress } from './kqmRunProgress'
import type { KqmRunSettings } from './kqmRunSettings'
import {
  createProblemScreener,
  createSetScreener,
  screenedSets,
} from './kqmScreen'
import {
  PLAYS_KEPT,
  SEARCHES_KEPT,
  SETS_SEARCHED,
  SETS_SEARCHED_FULL,
  SETTLE_AGAIN,
  sharesEnergyRecharge,
  TWO_PIECE_CLASSES,
  twoPieceClasses,
} from './kqmSearchSizes'
import type { MemberSpace, Problem, Score } from './kqmSpace'
import { better, compile } from './kqmSpace'
import { kqmOwnSettings, kqmSimGear } from './kqmTeam'
import type {
  KqmBuild,
  KqmRanking,
  KqmResult,
  KqmStep,
  KqmWeapon,
} from './kqmTypes'

export interface Counter {
  done: number
  total: number
  onDone?: () => void
}

/** A build found, with its score in `problem` */
export interface FoundBuild {
  build: KqmBuild
  score: Score
  problem: Problem
  /** It changes the play a little, left out of its score or only estimated (`judgeRough`) */
  rough?: true
}

/**
 * The run's searches and the progress it shows: set and artifact searches (queued on the workers,
 * kept per way of playing), the problem for a member's weapon among the others' builds, the
 * rotation as played with candidate builds, and the teammates' re-searches after a change
 */
export function createKqmRunSearches(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  {
    comparison,
    database,
    from,
    inline,
    isCancelled,
    mainsSearched,
    onStep,
    skipRankings,
  }: {
    comparison: KqmRunRequest['comparison']
    database: KqmRunRequest['database']
    from: KqmRunRequest['from']
    inline: KqmRunRequest['inline']
    isCancelled: NonNullable<KqmRunRequest['isCancelled']>
    mainsSearched: KqmRunRequest['mainsSearched']
    onStep: KqmRunRequest['onStep']
    skipRankings: KqmRunRequest['skipRankings']
  }
) {
  const {
    attacksNow,
    calculator,
    calculatorOn,
    kqm,
    members,
    optimized,
    played,
    replay,
    exactTimeNow,
    rotationTimeNow,
    standardOf,
  } = runSettings
  const {
    bonusStats,
    builder,
    candidatesOf,
    characters,
    conditionalOverrides,
    conditionals,
    constellations,
    filtersFor,
    gearOf,
    ownBuilds,
    problemKey,
    rankedMembers,
    setsOf,
    setupNow,
    spaces,
    work,
  } = runProblems

  const soFar: Pick<KqmStep, 'tried' | 'best'> = { tried: 0 }
  const progress = createKqmRunProgress({
    full: !!kqm.fullSearch,
    ranks: !!rankedMembers.length,
    onStep: (step) => onStep?.({ ...step, ...soFar }),
  })
  /** Members short of a requirement, by their last score (the ER calculator's has everyone's) */
  const short = new Set<CharacterKey>()
  /** The team as just scored in `ck`'s search, on the rotation as it plays now */
  const noteScore = (ck: CharacterKey, { total, deficit }: Score) => {
    if (calculator.value) short.clear()
    if (deficit > DEFICIT_TOL) short.add(ck)
    else short.delete(ck)
    if (!short.size) soFar.best = { total, rotationTime: rotationTimeNow() }
  }
  const cancelled = (e: unknown) =>
    e instanceof KqmSearchCancelled ? new TeamOptCancelled() : e

  /** A set's search (main stats and rolls), in a worker; each one once per run */
  const setSearches = new Map<string, Promise<KqmSetSearch | undefined>>()
  const exactRolls = !!kqm.fullSearch
  const choices = new WeakMap<Problem, KqmMains[]>()
  function mainsFor(ck: CharacterKey, problem: Problem) {
    let mains = choices.get(problem)
    if (!mains) {
      mains = distinctMains(problem, spaces.get(ck)!.mains)
      choices.set(problem, mains)
    }
    return mains
  }
  const setSearch = (
    ck: CharacterKey,
    problem: Problem,
    sets: KqmSets,
    counter?: Counter
  ) => {
    // Only set counts read by the formula and the rarity mix affect the roll search.
    const relevant = Object.fromEntries(
      Object.entries(sets).filter(([key]) => problem.scales.has(key))
    )
    const four = kqmFourStarPieces(sets, kqmMainValues())
    const key = `${problem.spec.id}|${four}|${kqmSetsId(relevant)}|${mainsSearched ?? 'default'}|${exactRolls}`
    let search = setSearches.get(key)
    // (searched before, in the run or an earlier comparison)
    if (!search && work.value.searches.has(key)) {
      search = Promise.resolve(work.value.searches.get(key))
    }
    if (!search) {
      const task: KqmSetTask = {
        problem: problem.spec,
        local: problem,
        sets,
        mains: mainsFor(ck, problem),
        ...(mainsSearched !== undefined && { mainsSearched }),
        ...(exactRolls && { exact: true }),
      }
      const { searches } = work.value
      const rawSearch = inline
        ? Promise.resolve(
            searchSet(
              problem,
              sets,
              task.mains,
              kqmMainValues(),
              mainsSearched,
              exactRolls
            )
          )
        : queueKqmSetTasks([task], kqmMainValues(), isCancelled)[0]
      search = rawSearch.then((r) => {
        soFar.tried += r?.tried ?? 0
        // (kept for the comparisons after; the oldest go first)
        searches.set(key, r)
        if (searches.size > SEARCHES_KEPT)
          searches.delete(searches.keys().next().value!)
        return r
      })
      setSearches.set(key, search)
      const release = () => {
        if (setSearches.get(key) === search) setSearches.delete(key)
      }
      search.then(release, release)
    }
    if (counter) {
      counter.total++
      search.then(
        () => {
          counter.done++
          counter.onDone?.()
        },
        () => undefined
      )
    }
    return search
  }

  /**
   * 4-piece sets, and 2+2 of the best 2-piece bonuses: sets with the same bonus are one class
   * (named by the best-known set), paired with another class or with a second set of its own (two
   * 2-piece ATK sets stack: Gladiator's Finale + Shimenawa's Reminiscence)
   */
  const setCombos = (
    problem: Problem,
    space: MemberSpace,
    current: KqmBuild,
    screen?: (sets: KqmSets) => Score
  ): KqmSets[] => {
    const value = screen ?? createProblemScreener(problem, current, space.mains)
    const classes = twoPieceClasses(
      space.two,
      (k) => value({ [k]: 2 }),
      value({}),
      pref
    )
    const worth = createSetScreener(
      problem,
      current,
      space.mains
    )(classes.map(({ sets: [k] }) => ({ [k]: 2 })))
    const kept = classes
      .map((own, i) => ({ ...own, score: worth[i] }))
      .sort(byScore)
      .slice(0, TWO_PIECE_CLASSES)
    return [
      ...space.four.map((k) => ({ [k]: 4 }) as KqmSets),
      ...kept.flatMap((a, i) => [
        // (a bonus worth nothing to the member is not doubled)
        ...(a.sets.length > 1 && a.gains
          ? [{ [a.sets[0]]: 2, [a.sets[1]]: 2 } as KqmSets]
          : []),
        ...kept
          .slice(i + 1)
          .map((b) => ({ [a.sets[0]]: 2, [b.sets[0]]: 2 }) as KqmSets),
      ]),
    ]
  }
  /**
   * Builds of a member's judged roughly, against the others and `than`: those that may be the best
   * are found `again` on their own play, the rest count as much more or less as they did then
   */
  const judgeRough = async (
    ck: CharacterKey,
    found: readonly FoundBuild[],
    again: (rough: FoundBuild) => Promise<FoundBuild | undefined>,
    than?: Score
  ): Promise<FoundBuild[]> => {
    if (!found.some(({ rough }) => rough)) return [...found]
    const best = found.reduce(
      (most, { score, rough }) => (rough ? most : Math.max(most, score.total)),
      than?.total ?? 0
    )
    return (
      await Promise.all(
        found.map(async (own) => {
          if (!own.rough) return own
          const factor = ownPlays.factor(ck, own.build)
          const { total } = own.score
          if (!ownPlays.isNear(total, factor, best))
            return factor === undefined
              ? own
              : { ...own, score: { ...own.score, total: total * factor } }
          const exact = await again(own)
          if (exact && total)
            ownPlays.learn(ck, own.build, exact.score.total / total)
          return exact
        })
      )
    ).flatMap((own) => own ?? [])
  }
  const byScore = (a: { score: Score }, b: { score: Score }) =>
    compareScores(a.score, b.score)
  /** `searchArtifacts` with the problem at hand (its searches queued now) */
  const searchWith = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    problem: Problem,
    {
      setsList,
      setsKept = kqm.fullSearch ? SETS_SEARCHED_FULL : SETS_SEARCHED,
      counter,
      roughly,
      ownSets,
    }: {
      setsList?: KqmSets[]
      setsKept?: number
      counter?: Counter
      /** Gear judged roughly: its builds are `rough` when they change the play */
      roughly?: Roughly
      /** (`problemFor`) */
      ownSets?: true
    } = {}
  ): Promise<FoundBuild[]> => {
    const space = spaces.get(ck)!
    const current = state[ck]!
    const screen =
      !setsList || setsList.length > setsKept
        ? createProblemScreener(problem, current, space.mains)
        : undefined
    const skillSets = (sets: KqmSets) => ownPlays.skillSets(ck, sets)
    const changesSkills = (sets: KqmSets) =>
      !!Object.keys(skillSets(sets)).length
    const combos = (
      setsList ?? setCombos(problem, space, current, screen)
    ).filter(
      (sets) =>
        (setsList && setsList.length <= setsKept) ||
        !changesSkills(sets) ||
        !ownPlays.isFar(ck, sets)
    )
    // (a set by itself is judged by its own play)
    const [alone] = combos.length === 1 ? combos : []
    const exactly = (sets: KqmSets) =>
      kqmSetsId(sets) === kqmSetsId(current.sets)
        ? problem
        : problemFor(
            ck,
            weapon,
            { ...state, [ck]: { ...current, sets } },
            { roughly, ownSets }
          )
    const problemAlone = alone && (await exactly(alone))
    const problemOf = alone
      ? () => problemAlone
      : await problemsBySets(ck, weapon, state, combos, roughly)
    const sorted =
      combos.length <= setsKept
        ? combos.map((sets) => ({ sets }))
        : screenedSets(
            combos,
            (sets) => problemOf(sets) ?? problem,
            current,
            space.mains
          )
    // (a set that changes whole Skills too: what it asks of the teammates is settled after)
    const kept = sorted
      .filter(({ sets }, i) => i < setsKept || changesSkills(sets))
      .map(({ sets }) => sets)
    const search = async (
      sets: KqmSets,
      own: Problem | undefined
    ): Promise<FoundBuild | undefined> => {
      const r = own && (await setSearch(ck, own, sets, counter))
      return (
        r && {
          build: {
            weapon,
            sets,
            mains: r.mains,
            rolls: r.rolls,
            ...(own.standard !== 'kqms' && { standard: own.standard }),
            ...(r.layout && { layout: r.layout }),
          },
          score: r.score,
          problem: own,
        }
      )
    }
    const found = (
      await Promise.all(kept.map((sets) => search(sets, problemOf(sets))))
    ).flatMap((own) => own ?? [])
    const judged = await judgeRough(
      ck,
      found.map((own) =>
        !alone && ownPlays.changesLittle(ck, { sets: own.build.sets })
          ? { ...own, rough: true }
          : own
      ),
      async ({ build: { sets } }) => search(sets, await exactly(sets))
    )
    judged.sort(byScore)
    if (kept.length > 1)
      for (const { build, score } of judged)
        if (changesSkills(build.sets))
          ownPlays.noteBehind(ck, build.sets, score, judged[0].score)
    return roughly?.[ck]?.weapon && ownPlays.changesLittle(ck, { weapon })
      ? judged.map((own) => ({ ...own, rough: true }))
      : judged
  }

  const rankings: Partial<Record<CharacterKey, KqmRanking>> = {}

  // A quick search (not `TeamOptKqm.fullSearch`): after the first round each member keeps its contenders,
  // the weapons and sets near its best besides its build's and the ones that give the team
  // something; the later rounds, the replays' candidates and the rankings use only them (a
  // comparison or a refit searches what its run allows)
  const quick = !kqm.fullSearch && !comparison && (!from || !!skipRankings)
  const narrowed = { value: false }
  const weaponScreens = new Map<
    CharacterKey,
    { weapon: KqmWeapon; score: Score }[]
  >()
  const screenedOut: NonNullable<KqmResult['screenedOut']> = {}

  // Rounds of member steps (each member's search with the others' builds fixed), until no
  // build changes. A step is skipped when its result is known: its last one changed nothing and
  // no other build changed since.
  const descent = {
    rounds: 0,
    changes: 0,
    lastDescendScore: undefined as Score | undefined,
  }
  const lastChange: Partial<Record<CharacterKey, number>> = {}
  const settled: Partial<Record<CharacterKey, number>> = {}
  /** The builds the play now was played with, and those whose stats it read */
  const lastReplayed: { value: Partial<Record<CharacterKey, KqmBuild>> } = {
    value: {},
  }
  const lastRead: typeof lastReplayed = { value: {} }
  const ownPlays = createOwnPlays({
    candidatesOf,
    lastRead,
    lastReplayed,
    play: playBuilds,
    playedNow: () => (replay ? played.value : undefined),
  })
  /** The plays so far by all they depend on but the gear worn (`KqmPlayed.gearAnswers`) */
  const plays: {
    candidates: PlayCandidates
    rules: string
    played: KqmPlayed
  }[] = []
  /** The rotation as builds play it, wearing the gear of `worn` */
  function playBuilds(
    read: Partial<Record<CharacterKey, KqmBuild>>,
    gearWorn: Partial<Record<CharacterKey, KqmBuild>>,
    only?: PlayCandidates
  ) {
    const { arts, weapons } = gearOf(read)
    // (juanlab: own members play with their gear from the start)
    const worn = { ...gearWorn, ...ownBuilds }
    // (every member's allowed sets and weapons as candidates: the effects that only open their
    // own buff windows are played for each of them, so the search judges every option with
    // its effects in the rotation, not only the ones already worn)
    const everyone: PlayCandidates = Object.fromEntries(
      // (juanlab: own members too)
      members.map(({ characterKey: ck }) => [ck, candidatesOf(ck)])
    )
    const candidates = only ?? everyone
    const gear = Object.fromEntries(
      // (juanlab: own members too)
      members.map(({ characterKey: ck }) => [
        ck,
        {
          ...(worn[ck] ? kqmSimGear(worn[ck]!) : {}),
          candidates: { ...candidates[ck], hits: true as const },
        },
      ])
    )
    // (one played with more candidates than are left has the windows of those left too)
    const rules = JSON.stringify(conditionals.value.extra)
    const known = plays.find(
      (p) =>
        p.rules === rules &&
        p.played.gearAnswers &&
        !p.played.readsStats &&
        playsAs(p.played.gearAnswers, gear) &&
        hasCandidates(p.candidates, candidates)
    )
    if (known) return known.played
    const keep = (played: KqmPlayed | undefined) => {
      if (
        played?.gearAnswers &&
        !played.readsStats &&
        hasCandidates(candidates, everyone)
      )
        plays.push({ candidates, played, rules })
      if (plays.length > PLAYS_KEPT) plays.shift()
      return played
    }
    const played = replay?.({
      constellations,
      gear,
      overrides: {
        arts,
        weapons,
        characters,
        extraConditionals: conditionals.value.extra,
        conditionalOverrides,
        bonusStats,
        ...kqmOwnSettings(kqm),
      },
    })
    return played instanceof Promise ? played.then(keep) : keep(played)
  }
  /**
   * The problem of `ck` with `weapon` for each of `combos`: one for all the sets but those that
   * change whole Skills, the little that others change left out
   */
  const problemsBySets = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    combos: readonly KqmSets[],
    roughly?: Roughly
  ) => {
    const current = state[ck]!
    const byPlay = new Map<string, Problem | undefined>()
    const idOf = (sets: KqmSets) => JSON.stringify(ownPlays.skillSets(ck, sets))
    for (const sets of combos) {
      const id = idOf(sets)
      if (byPlay.has(id)) continue
      byPlay.set(
        id,
        await problemFor(
          ck,
          weapon,
          { ...state, [ck]: { ...current, sets } },
          { roughly: { ...roughly, [ck]: { ...roughly?.[ck], sets: true } } }
        )
      )
    }
    return (sets: KqmSets) => byPlay.get(idOf(sets))
  }

  /**
   * The teammates whose requirements change when `ck` holds `weapon` instead of its weapon in
   * `state` (an energy weapon: Favonius particles, a weapon's energy in the ER calculator or in
   * KQM's weapon window), and those with one for Energy Recharge that either weapon shares
   */
  const affectedBy = async (
    ck: CharacterKey,
    { weapon, sets }: Pick<KqmBuild, 'weapon' | 'sets'>,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    roughly?: Roughly
  ) => {
    const own = state[ck]
    const shares =
      sharesEnergyRecharge(weapon.key) ||
      (!!own && sharesEnergyRecharge(own.weapon.key))
    // (another refinement of the same weapon is another weapon: Favonius R1 and R5 proc unlike)
    if (
      !own ||
      (!shares &&
        own.weapon.key === weapon.key &&
        own.weapon.refinement === weapon.refinement &&
        JSON.stringify(ownPlays.skillSets(ck, own.sets)) ===
          JSON.stringify(ownPlays.skillSets(ck, sets)))
    )
      return []
    const candidate = { ...state, [ck]: { ...own, weapon, sets } }
    const before = filtersFor(
      state,
      calculatorOn(state, (await ownPlays.of(state))?.played)
    )
    const after = filtersFor(
      candidate,
      calculatorOn(
        candidate,
        (await ownPlays.of(candidate, { roughly }))?.played
      )
    )
    return optimized
      .map((m) => m.characterKey)
      .filter(
        (j) =>
          j !== ck &&
          (JSON.stringify(before[j]) !== JSON.stringify(after[j]) ||
            (shares && requiredRecharge(after[j]) > 100))
      )
  }
  const buildInline = createKqmBuilder(database)
  /** `ownSets`: its search tries no other sets than those it has in `state` */
  const problemFor = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    { roughly, ownSets }: { roughly?: Roughly; ownSets?: true } = {}
  ): Promise<Problem | undefined> => {
    const { key: asked, base } = problemKey(ck, weapon, state)
    const { problems } = work.value
    const baseAttacks = attacksNow()
    const withWeapon = { ...state, [ck]: { ...state[ck]!, weapon } }
    const baseCalculator = calculatorOn(withWeapon)
    const own = await ownPlays.of(withWeapon, {
      roughly,
      searched: ownSets ? undefined : ck,
    })
    const candidate = own?.played
    const play = own ? `|play=${own.id}` : ''
    const settings = candidate
      ? calculatorOn(withWeapon, candidate)
      : baseCalculator
    const targets = () => {
      const filters = filtersFor(withWeapon, settings)
      return settings || sharesEnergyRecharge(weapon.key)
        ? filters
        : { [ck]: filters[ck] ?? {} }
    }
    // The formulas read the member's own sets and rolls by the requirements they leave alone:
    // those that ask for the same share a problem.
    const key = problems.sharedKey(
      asked + play,
      () => `${base}${play}|${JSON.stringify(targets())}`
    )
    return problems.get(key, async () => {
      if (isCancelled()) throw new TeamOptCancelled()
      const { arts, weapons } = gearOf(withWeapon, ck)
      // (a candidate played longer or shorter than the play now: its damage counted over the play
      // now's length, so that problems of both compare as damage per second)
      const now = exactTimeNow()
      const time = candidate?.exactTime ?? candidate?.rotationTime
      const objectiveScale =
        time && now && time !== now ? now / time : undefined
      const problemSettings: KqmBuildSettings = {
        ...(objectiveScale !== undefined && { objectiveScale }),
        dyn: ck,
        arts,
        attacks: candidate?.attacks ?? baseAttacks,
        sets: setsOf(ck)?.sets,
        statFilters: targets(),
        weapons,
      }
      const setup = setupNow()
      const built = await (builder
        ? builder.build(setup, problemSettings)
        : buildInline(setup, problemSettings))
      return built && compile(built, standardOf(ck))
    })
  }

  /**
   * The best sets, main stats and rolls for `ck` with `weapon` (sets limited to `setsList` if
   * given): the sets screened here, each one's main stats and rolls searched in the workers
   */
  const searchArtifacts = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    options: Parameters<typeof searchWith>[4] = {}
  ): Promise<FoundBuild[]> => {
    const problem = await problemFor(ck, weapon, state, options)
    return problem ? searchWith(ck, weapon, state, problem, options) : []
  }

  /**
   * `build` for `ck` in `state`, with the teammates whose requirements its weapon changes searched
   * again (their weapons and sets kept): their artifacts then use the ER it frees, or make up
   * what it no longer gives. Their new builds, and the team's score with them; undefined when its
   * weapon changes nobody's requirement.
   */
  const settleTeammates = async (
    ck: CharacterKey,
    build: KqmBuild,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    { counter, rough }: { counter?: Counter; rough?: boolean } = {}
  ): Promise<
    { team: Partial<Record<CharacterKey, KqmBuild>>; score: Score } | undefined
  > => {
    const roughly: Roughly | undefined = rough
      ? { [ck]: { weapon: true, sets: true } }
      : undefined
    const asOwn = { roughly, ownSets: true } as const
    const affected = await affectedBy(ck, build, state, roughly)
    if (!affected.length) return undefined
    const next = { ...state, [ck]: build }
    const team: Partial<Record<CharacterKey, KqmBuild>> = {}
    let score: Score | undefined
    for (const j of affected) {
      const own = next[j]!
      const problem = await problemFor(j, own.weapon, next, asOwn)
      if (!problem) continue
      const current = scoreOf(problem, kqmValues(own))
      const search = (from: Partial<Record<CharacterKey, KqmBuild>>) =>
        searchArtifacts(j, own.weapon, from, {
          setsList: [own.sets],
          setsKept: 1,
          counter,
          ...asOwn,
        })
      let [top] = await search(next)
      // (a Favonius holder's requirement follows its own CRIT: a build found under its old one is
      // scored under its own, and searched again from there while it misses it)
      let asked = problem
      for (let again = 0; top && isFavonius(own.weapon.key); again++) {
        const mine = { ...next, [j]: top.build }
        const itself = await problemFor(j, own.weapon, mine, asOwn)
        if (!itself) break
        top = {
          build: top.build,
          score: scoreOf(itself, kqmValues(top.build)),
          problem: itself,
        }
        if (
          top.score.deficit <= DEFICIT_TOL ||
          itself.spec.id === asked.spec.id
        )
          break
        if (again >= SETTLE_AGAIN) break
        asked = itself
        const [found] = await search(mine)
        if (!found || !better(found.score, top.score)) break
        top = found
      }
      if (top && better(top.score, current)) {
        next[j] = top.build
        team[j] = top.build
        score = top.score
      } else score = current
    }
    return score ? { team, score } : undefined
  }

  return {
    cancelled,
    descent,
    lastChange,
    judgeRough,
    lastRead,
    lastReplayed,
    narrowed,
    noteScore,
    playBuilds,
    ownPlays,
    problemFor,
    problemsBySets,
    progress,
    quick,
    rankings,
    screenedOut,
    searchArtifacts,
    searchWith,
    setCombos,
    setSearches,
    settleTeammates,
    settled,
    soFar,
    weaponScreens,
  }
}

export type KqmRunSearches = ReturnType<typeof createKqmRunSearches>
