import {
  energyMethod,
  isFavonius,
  ownEnergySets,
} from '@genshin-optimizer/engine/energy'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { playsAs } from '@genshin-optimizer/engine/sim'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import { hasAmounts } from '@genshin-optimizer/engine/team'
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
  searchSet,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import { kqmMainValues, kqmSetsId } from './kqmArtifacts'
import type { KqmBuildSettings } from './kqmBuild'
import { createKqmBuilder, formulasRequired, withErRequired } from './kqmBuild'
import { critOf, underOwnCrit, withCrit } from './kqmOwnCrit'
import type { Itself, PlayCandidates, Roughly } from './kqmOwnPlays'
import { createOwnPlays, hasCandidates } from './kqmOwnPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import { playedKey } from './kqmRunProblems'
import { createKqmRunProgress } from './kqmRunProgress'
import type { KqmRunSettings } from './kqmRunSettings'
import { createProblemScreener, screenedSets, setCombos } from './kqmScreen'
import {
  PLAYS_KEPT,
  SEARCHES_KEPT,
  SETS_SEARCHED,
  SETS_SEARCHED_FULL,
  sharesEnergyRecharge,
} from './kqmSearchSizes'
import type { Problem, Score } from './kqmSpace'
import { compile } from './kqmSpace'
import { kqmOwnSettings, kqmSimGear } from './kqmTeam'
import type { KqmBuild, KqmRanking, KqmStep, KqmWeapon } from './kqmTypes'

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
  itself?: Itself
  /** How its problem was judged */
  as?: ProblemOptions
}

interface ProblemOptions {
  roughly?: Roughly
  /** Its search tries no other sets than those it has now */
  ownSets?: true
  /** For a build near the best (`ownPlays.of`) */
  itself?: Itself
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
    isRefit,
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
    builds,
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

  /**
   * How the run searches now: while it is `settling`, after the first round each member keeps its
   * contenders, the weapons and sets near its best besides its build's and the ones that give the
   * team something; the later rounds, the replays' candidates and the rankings use only them (a
   * comparison or a refit searches what its run allows). Then it goes on with all it may use and
   * proven rolls (`widen`).
   */
  const effort = { settling: !comparison && (!from || !!skipRankings) }

  const soFar: Pick<KqmStep, 'tried' | 'best'> = { tried: 0 }
  const progress = createKqmRunProgress({
    ranks: !!rankedMembers.length,
    members: optimized.length,
    settling: () => effort.settling,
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
  /** The rolls of a set's search proven, more sets searched with each weapon */
  const inFull = () => !effort.settling
  /** A member's distinct main stats, by those its problem reads: most problems read the same */
  const choices = new WeakMap<
    readonly KqmMains[],
    { keys: string[]; byRead: Map<string, KqmMains[]> }
  >()
  function mainsFor(ck: CharacterKey, problem: Problem) {
    const { mains } = spaces.get(ck)!
    let own = choices.get(mains)
    if (!own) {
      const keys = mains.flatMap((m) => [m.sands, m.goblet, m.circlet])
      choices.set(
        mains,
        (own = { keys: [...new Set<string>(keys)], byRead: new Map() })
      )
    }
    const read = own.keys.filter((key) => problem.scales.has(key)).join()
    let distinct = own.byRead.get(read)
    if (!distinct)
      own.byRead.set(read, (distinct = distinctMains(problem, mains)))
    return distinct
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
    const exact = inFull()
    const key = `${problem.spec.id}|${four}|${kqmSetsId(relevant)}|${mainsSearched ?? 'default'}|${exact}`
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
        ...(exact && { exact: true }),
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
              exact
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
   * Builds of a member's judged roughly beside the others of `state`, against each other and
   * `than`: those that may be the best are found `again` on their own play, the rest count as much
   * more or less as they did then
   */
  const judgeRough = async (
    ck: CharacterKey,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    found: readonly FoundBuild[],
    again: (rough: FoundBuild) => Promise<FoundBuild | undefined>,
    than?: Score
  ): Promise<FoundBuild[]> => {
    if (!found.some(({ rough }) => rough)) return [...found]
    let best = than?.total ?? 0
    // (the best may be that for its own play alone: the others' may gain as much)
    let gained: number | undefined
    for (const { build, rough, score } of found)
      if (!rough && score.total > best) {
        best = score.total
        gained = ownPlays.factor(ck, build, state)
      }
    return (
      await Promise.all(
        found.map(async (own) => {
          if (!own.rough) return own
          const factor = ownPlays.factor(ck, own.build, state)
          const { total } = own.score
          if (!ownPlays.isNear(ck, own.build, state, total, best, gained))
            return factor === undefined
              ? own
              : { ...own, score: { ...own.score, total: total * factor } }
          const exact = await again(own)
          if (exact && total)
            ownPlays.learn(ck, own.build, state, exact.score.total / total)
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
      setsKept = inFull() ? SETS_SEARCHED_FULL : SETS_SEARCHED,
      counter,
      roughly,
      ownSets,
      itself,
      every = false,
      keepCrit = false,
    }: ProblemOptions & {
      setsList?: KqmSets[]
      setsKept?: number
      counter?: Counter
      /** Each set's build is for use, not only the best one's */
      every?: boolean
      /** One set, with no less CRIT Rate on its artifacts than the build in `state` has */
      keepCrit?: boolean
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
    const exact: ProblemOptions = { roughly, ownSets, itself }
    const exactly = (sets: KqmSets) =>
      kqmSetsId(sets) === kqmSetsId(current.sets)
        ? problem
        : problemFor(
            ck,
            weapon,
            { ...state, [ck]: { ...current, sets } },
            exact
          )
    const keep = (key: string, make: () => Problem | undefined) =>
      work.value.problems.get(key, async () => make())
    let problemAlone = alone && (await exactly(alone))
    if (problemAlone && keepCrit) {
      const free = problemAlone
      const crit = critOf(current)
      problemAlone = await keep(`${free.spec.id}|crit=${crit}`, () =>
        withCrit(free, ck, crit)
      )
    }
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
      own: Problem | undefined,
      as: ProblemOptions | undefined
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
          as,
          ...(itself && { itself }),
        }
      )
    }
    const asSets = alone ? exact : setsRoughly(ck, roughly)
    const found = (
      await Promise.all(
        kept.map((sets) => search(sets, problemOf(sets), asSets))
      )
    ).flatMap((own) => own ?? [])
    const judged = await judgeRough(
      ck,
      state,
      found.map((own) =>
        !alone && ownPlays.changesLittle(ck, { sets: own.build.sets })
          ? { ...own, rough: true }
          : own
      ),
      async ({ build: { sets } }) => search(sets, await exactly(sets), exact)
    )
    judged.sort(byScore)
    if (kept.length > 1)
      for (const { build, score } of judged)
        if (changesSkills(build.sets))
          ownPlays.noteBehind(ck, build.sets, score, judged[0].score)
    const settings = calculator.value
    const byCrit =
      settings && energyMethod(settings) === 'timed' && isFavonius(weapon.key)
    const held = byCrit
      ? await underOwnCrit(judged, {
          every,
          member: ck,
          now: current,
          problemOf: ({ build, as }) =>
            problemFor(ck, weapon, { ...state, [ck]: build }, as),
          searchSet: (sets, own, { as }) => search(sets, own, as),
          keep,
        })
      : judged
    return roughly?.[ck]?.weapon && ownPlays.changesLittle(ck, { weapon })
      ? held.map((own) => ({ ...own, rough: true }))
      : held
  }

  const rankings: Partial<Record<CharacterKey, KqmRanking>> = {}

  const narrowed = { value: false }
  const weaponScreens = new Map<
    CharacterKey,
    { weapon: KqmWeapon; score: Score }[]
  >()

  // Rounds of member steps (each member's search with the others' builds fixed), until no
  // build changes. A step is skipped when its result is known: its last one changed nothing and
  // no other build changed since.
  const descent = {
    rounds: 0,
    changes: 0,
    lastDescendScore: undefined as Score | undefined,
    /** What `lastDescendScore` is of */
    lastDescendOf: undefined as
      | { problem: Problem; build: KqmBuild }
      | undefined,
  }
  const lastChange: Partial<Record<CharacterKey, number>> = {}
  const settled: Partial<Record<CharacterKey, number>> = {}
  /** The builds the play now was played with, and those whose stats it read */
  const lastReplayed: { value: Partial<Record<CharacterKey, KqmBuild>> } = {
    value: {},
  }
  const lastRead: typeof lastReplayed = { value: {} }
  /** The play now is the rotation without any gear */
  const bare = { value: false }
  const ownPlays = createOwnPlays({
    bare,
    builds,
    candidatesOf,
    lastRead,
    lastReplayed,
    play: playBuilds,
    playedNow: () => (replay ? played.value : undefined),
  })
  /**
   * The plays so far by all they depend on but the gear worn (`KqmPlayed.gearAnswers`) and the
   * artifacts' stats they read (`statsRead`)
   */
  const plays: {
    candidates: PlayCandidates
    rules: string
    /** Those whose stats it read, if any */
    weapons: string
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
    const held = JSON.stringify(
      optimized.map(({ characterKey: ck }) => read[ck]?.weapon)
    )
    const known = plays.find(
      ({ played, ...p }) =>
        p.rules === rules &&
        played.gearAnswers &&
        (!played.readsStats ||
          (p.weapons === held &&
            !!played.statsRead &&
            hasAmounts(arts, played.statsRead))) &&
        playsAs(played.gearAnswers, gear) &&
        hasCandidates(p.candidates, candidates)
    )
    if (known) return known.played
    const keep = (played: KqmPlayed | undefined) => {
      if (
        played?.gearAnswers &&
        (!played.readsStats || played.statsRead) &&
        hasCandidates(candidates, everyone)
      )
        plays.push({ candidates, played, rules, weapons: held })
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
  const setsRoughly = (
    ck: CharacterKey,
    roughly: Roughly | undefined
  ): ProblemOptions => ({
    roughly: { ...roughly, [ck]: { ...roughly?.[ck], sets: true } },
  })
  /**
   * The problem of `ck` with `weapon` for each of `combos`: one for all the sets that play alike
   * but for the little that some of them add, which is left out, and give it the same Energy
   */
  const problemsBySets = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    combos: readonly KqmSets[],
    roughly?: Roughly
  ) => {
    const current = state[ck]!
    const idOf = (sets: KqmSets) =>
      `${ownPlays.kindOf(ck, sets)}${calculator.value ? ownEnergySets(sets) : ''}`
    // (each kind's requirement is its first set's, the current sets' where they are of it)
    const alike = new Map<string, KqmSets>()
    const kinds = new Set(combos.map(idOf))
    for (const sets of combos) {
      const id = idOf(sets)
      if (kinds.has(id) && !alike.has(id)) alike.set(id, sets)
    }
    const byPlay = new Map(
      await Promise.all(
        [...alike].map(
          async ([id, sets]) =>
            [
              id,
              await problemFor(
                ck,
                weapon,
                { ...state, [ck]: { ...current, sets } },
                setsRoughly(ck, roughly)
              ),
            ] as const
        )
      )
    )
    return (sets: KqmSets) => byPlay.get(idOf(sets))
  }

  const buildInline = createKqmBuilder(database)
  const problemFor = async (
    ck: CharacterKey,
    weapon: KqmWeapon,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    { roughly, ownSets, itself }: ProblemOptions = {}
  ): Promise<Problem | undefined> => {
    const { key: stateKey, base } = problemKey(ck, weapon, state)
    const { problems } = work.value
    // (all as it is now: one built ahead can wait for its play while the run goes on to another)
    const baseAttacks = attacksNow()
    const setup = setupNow()
    const now = exactTimeNow()
    const sets = setsOf(ck)?.sets
    const withWeapon = { ...state, [ck]: { ...state[ck]!, weapon } }
    const baseCalculator = calculatorOn(withWeapon)
    const candidate = await ownPlays.of(withWeapon, {
      roughly,
      searched: ownSets ? undefined : ck,
      itself,
    })
    // (by how it goes, not by which it is: a comparison finds its run's problems by it)
    const play = candidate ? `|play=${playedKey(candidate, isRefit)}` : ''
    const settings = candidate
      ? calculatorOn(withWeapon, candidate)
      : baseCalculator
    type Filters = ReturnType<typeof filtersFor>
    let asked: Filters | undefined
    const required = (): Filters => {
      if (asked) return asked
      const filters = filtersFor(withWeapon, settings, setup)
      asked =
        settings || sharesEnergyRecharge(weapon.key)
          ? filters
          : { [ck]: filters[ck] ?? {} }
      return asked
    }
    // The formulas read the member's own sets and rolls by the requirements they leave alone:
    // those that ask for the same share a problem.
    const key = problems.sharedKey(
      stateKey + play,
      () => `${base}${play}|${JSON.stringify(required())}`
    )
    return problems.get(key, async () => {
      if (isCancelled()) throw new TeamOptCancelled()
      const built = await problems.formulas(
        `${base}${play}|${formulasRequired(required())}`,
        async () => {
          const { arts, weapons } = gearOf(withWeapon, ck)
          // (a candidate played longer or shorter than the play now: its damage counted over the
          // play now's length, so that problems of both compare as damage per second)
          const time = candidate?.exactTime ?? candidate?.rotationTime
          const objectiveScale =
            time && now && time !== now ? now / time : undefined
          const problemSettings: KqmBuildSettings = {
            ...(objectiveScale !== undefined && { objectiveScale }),
            dyn: ck,
            arts,
            attacks: candidate?.attacks ?? baseAttacks,
            sets,
            statFilters: required(),
            weapons,
          }
          return builder
            ? builder.build(setup, problemSettings)
            : buildInline(setup, problemSettings)
        }
      )
      return built && compile(withErRequired(built, required()), standardOf(ck))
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
    const [sets, ...others] = options.setsList ?? []
    // (one set: its own problem at once)
    const from =
      sets && !others.length
        ? { ...state, [ck]: { ...state[ck]!, sets } }
        : state
    const problem = await problemFor(ck, weapon, from, options)
    return problem ? searchWith(ck, weapon, from, problem, options) : []
  }

  return {
    bare,
    cancelled,
    descent,
    effort,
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
    rankings,
    searchArtifacts,
    searchWith,
    setSearches,
    settled,
    soFar,
    weaponScreens,
  }
}

export type KqmRunSearches = ReturnType<typeof createKqmRunSearches>
