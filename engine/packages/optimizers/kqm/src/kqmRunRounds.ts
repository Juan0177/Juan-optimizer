import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  compareScores,
  DEFICIT_TOL,
  scoreOf,
  yieldTask,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import {
  buildId,
  estimateKqmCatchUp,
  kqmSetsId,
  kqmValues,
  optionOrder,
  pref,
} from './kqmArtifacts'
import type { Roughly } from './kqmOwnPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import type { Counter, FoundBuild, KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import {
  createProblemScreener,
  createSetScreener,
  screenedSets,
} from './kqmScreen'
import {
  CRIT_ROUNDS,
  contendersOf,
  QUICK_FOUR,
  QUICK_TWO_CLASSES,
  QUICK_WEAPONS,
  teamSet,
  teamWeapon,
  twoPieceClasses,
  WEAPON_OPTION,
  WEAPONS_SEARCHED,
  weaponScreen,
} from './kqmSearchSizes'
import type { Problem, Score } from './kqmSpace'
import { better } from './kqmSpace'
import type { KqmBuild, KqmOption, KqmRanking, KqmWeapon } from './kqmTypes'
import { kqmCompareRefinements } from './kqmWeapons'

/** Trying the weapons' share of a member's search (a problem is built for each), by its time */
const WEAPONS_SHARE = 0.85
/** Searching the options' share of the rankings, by its time; then their rows are worked out */
const OPTIONS_SHARE = 0.85

/**
 * The run's rounds: a member's step (its best weapon and sets among the others' builds),
 * narrowing to the contenders a quick search tries in full, the descent over rounds until nothing
 * changes, and the rankings of every option
 */
export function createKqmRunRounds(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  runSearches: KqmRunSearches,
  { isCancelled }: { isCancelled: NonNullable<KqmRunRequest['isCancelled']> }
) {
  const { calculator, kqm, optimized, tick } = runSettings
  const {
    builds,
    keptMembers,
    rankedMembers,
    refitted,
    spaces,
    steps,
    weaponsFor,
  } = runProblems
  const {
    descent,
    judgeRough,
    lastChange,
    narrowed,
    noteScore,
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
    settleTeammates,
    settled,
    soFar,
    weaponScreens,
  } = runSearches

  /** Score every weapon with the current sets, then search sets for the finalists. */
  const memberStep = async (
    ck: CharacterKey,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    currentProblem: Problem | undefined,
    report: (of: 'weapons' | 'artifacts', done: number, total: number) => void,
    /** Work for this thread while the workers search (it stops once they are done) */
    whileSearching?: (done: () => boolean) => Promise<void>
  ) => {
    const current = state[ck]!
    const allowed = weaponsFor(ck, state)
    const { four, two, mains: spaceMains } = spaces.get(ck)!
    // A locked refit has only one possible weapon and set combination. Searching
    // the current sets already covers every permitted main stat and roll.
    if (
      refitted?.has(ck) &&
      allowed.length === 1 &&
      allowed[0].key === current.weapon.key &&
      allowed[0].refinement === current.weapon.refinement &&
      ((four.length === 1 && !two.length && current.sets[four[0]] === 4) ||
        (!four.length &&
          two.length === 2 &&
          two.every((key) => current.sets[key] === 2)))
    ) {
      await tick()
      soFar.tried++
      if (!currentProblem) return undefined
      return (
        await searchWith(ck, current.weapon, state, currentProblem, {
          setsList: [current.sets],
          setsKept: 1,
        })
      )[0]
    }
    const counter: Counter = { done: 0, total: 0 }
    const roughly: Roughly = { [ck]: { weapon: true } }
    // Tentative leaders can fall out of the top four. Their full searches would block the finalists.
    const withCurrentSets: ReturnType<typeof searchArtifacts>[] = []
    const screens: { weapon: KqmWeapon; score: Score; problem: Problem }[] = []
    const rawScreened: { weapon: KqmWeapon; score: Score }[] | undefined =
      quick && !narrowed.value ? [] : undefined
    // Keep a bounded prefetch window ahead of the loop so builder workers stay saturated
    // without queueing dozens of cloned `problemSettings.attacks` payloads in memory at once.
    const PREFETCH = 8
    const problems: (Promise<Problem | undefined> | undefined)[] = []
    const order = allowed.map((_, i) => i)
    const resetHeld = (build: KqmBuild | undefined) =>
      build && isSacrificialWeapon(build.weapon.key)
    const overlap =
      kqm.fullSearch &&
      runSettings.replay &&
      !Object.values(state).some(resetHeld) &&
      !Object.values(runSearches.lastReplayed.value).some(resetHeld)
    const resets = overlap
      ? order.filter((i) => isSacrificialWeapon(allowed[i].key))
      : []
    // Start independent resets first, but consume ordinary weapons while the replay runs.
    const deferred = resets.slice(0, PREFETCH - 1)
    const sequence = deferred.length
      ? [...order.filter((i) => !deferred.includes(i)), ...deferred]
      : order
    const enqueueProblem = (index: number) => {
      if (problems[index]) return
      const p = problemFor(ck, allowed[index], state, { roughly })
      p.catch(() => undefined)
      problems[index] = p
    }
    for (const i of deferred) enqueueProblem(i)
    const window = PREFETCH - deferred.length
    for (let k = 0; k < Math.min(window, sequence.length); k++)
      enqueueProblem(sequence[k])
    for (const [i, index] of sequence.entries()) {
      const weapon = allowed[index]
      await tick()
      report('weapons', i, allowed.length)
      const problem = await problems[index]
      problems[index] = undefined
      if (i + window < sequence.length) enqueueProblem(sequence[i + window])
      if (!problem) continue
      rawScreened?.push({ weapon, score: scoreOf(problem, kqmValues(current)) })
      const { total, deficit } = createProblemScreener(
        problem,
        current,
        spaceMains
      )(current.sets)
      const factor = ownPlays.factor(ck, { weapon }) ?? 1
      const score = { total: total * factor, deficit }
      screens[index] = { weapon, score, problem }
      const found = searchWith(ck, weapon, state, problem, {
        setsList: [current.sets],
        setsKept: 1,
        counter,
        roughly,
      })
      found.catch(() => undefined)
      withCurrentSets[index] = found
    }
    soFar.tried += allowed.length
    // Both tie breaks follow the original weapon order, independent of worker completion.
    const screened = screens.filter(Boolean)
    screened.sort((a, b) => compareScores(a.score, b.score))
    const finalists = screened.slice(0, WEAPONS_SEARCHED)
    const found = finalists.map(({ weapon, problem }) =>
      searchWith(ck, weapon, state, problem, { counter, roughly })
    )
    if (
      allowed.some((w) => w.key === current.weapon.key) &&
      !finalists.some(({ weapon }) => weapon.key === current.weapon.key)
    )
      found.push(
        searchArtifacts(ck, current.weapon, state, { counter, roughly })
      )
    counter.onDone = () => report('artifacts', counter.done, counter.total)
    report('artifacts', counter.done, counter.total)
    const all = Promise.all([...found, ...withCurrentSets.filter(Boolean)])
    let finished = false
    all.then(
      () => {
        finished = true
      },
      () => {
        finished = true
      }
    )
    await whileSearching?.(() => finished)
    const results = await all
    const tops = new Map<string, FoundBuild>()
    for (const [top] of results) {
      if (!top) continue
      const { weapon, sets } = top.build
      const id = `${weapon.key}@${weapon.refinement}|${kqmSetsId(sets)}`
      const same = tops.get(id)
      if (!same || better(top.score, same.score)) tops.set(id, top)
    }
    const judged = await judgeRough(
      ck,
      [...tops.values()],
      async ({ build: { weapon, sets } }) =>
        (
          await searchArtifacts(ck, weapon, state, {
            setsList: [sets],
            setsKept: 1,
          })
        )[0]
    )
    let best: FoundBuild | undefined
    for (const top of judged)
      if (!best || better(top.score, best.score)) best = top
    if (rawScreened) weaponScreens.set(ck, weaponScreen(rawScreened, judged))
    return best
  }

  /**
   * While a member's artifacts are searched (in the workers), this thread builds the next
   * member's problems as if this member's build stays: it usually does once the builds have
   * settled, and then the next step finds them built
   */
  const prebuild =
    (ck: CharacterKey, state: Partial<Record<CharacterKey, KqmBuild>>) =>
    async (done: () => boolean) => {
      if (keptMembers.has(ck) || (refitted && !refitted.has(ck))) return
      for (const weapon of weaponsFor(ck, state)) {
        await yieldTask()
        if (done() || isCancelled()) return
        await problemFor(ck, weapon, state, {
          roughly: { [ck]: { weapon: true } },
        }).catch(() => undefined)
      }
    }
  const narrowToContenders = async () => {
    narrowed.value = true
    const weaponId = (w: KqmWeapon) => `${w.key}@${w.refinement}`
    for (const { characterKey: ck } of optimized) {
      const space = spaces.get(ck)
      const build = builds[ck]
      if (!space || !build) continue
      const problem = await problemFor(ck, build.weapon, builds)
      if (!problem) continue
      const value = createProblemScreener(problem, build, space.mains)
      // (a weapon or set that gives the team Energy stays: what it frees teammates is found when
      // they are searched again)
      const screen = weaponScreens.get(ck) ?? []
      const keptWeapons = new Set(
        screen.length
          ? [
              ...contendersOf(
                screen.map((s) => ({
                  item: weaponId(s.weapon),
                  score: s.score,
                })),
                QUICK_WEAPONS
              ),
              weaponId(build.weapon),
              ...space.weapons
                .filter(
                  (w) =>
                    isFavonius(w.key) ||
                    isCalcEnergyWeapon(w.key) ||
                    isSacrificialWeapon(w.key) ||
                    teamWeapon(w.key)
                )
                .map(weaponId),
            ]
          : space.weapons.map(weaponId)
      )
      const problemOf = await problemsBySets(
        ck,
        build.weapon,
        builds,
        space.four.map((k) => ({ [k]: 4 }))
      )
      const changesSkills = space.four.filter(
        (k) => Object.keys(ownPlays.skillSets(ck, { [k]: 4 })).length
      )
      const four = screenedSets(
        space.four.map((k) => ({ [k]: 4 })),
        (sets) => problemOf(sets) ?? problem,
        build,
        space.mains
      )
        .map(({ sets, score: { total, deficit } }) => {
          const [item] = Object.keys(sets) as ArtifactSetKey[]
          const factor = ownPlays.factor(ck, { sets }) ?? 1
          return { item, score: { total: total * factor, deficit } }
        })
        .sort(
          (a, b) =>
            compareScores(a.score, b.score) || pref(a.item) - pref(b.item)
        )
      // (2-piece bonuses alike count once, as in `setCombos`: two sets of each kept, for its 2+2)
      const alike = twoPieceClasses(
        space.two,
        (k) => value({ [k]: 2 }),
        value({}),
        pref
      )
      const bonusWorth = createSetScreener(
        problem,
        build,
        space.mains
      )(alike.map(({ sets: [k] }) => ({ [k]: 2 })))
      const classes = alike
        .map((own, i) => ({ ...own, score: bonusWorth[i] }))
        .sort((a, b) => compareScores(a.score, b.score))
      // (the team's sets too: one may be handed over to this member later)
      const held = optimized.flatMap(
        ({ characterKey: k }) =>
          Object.keys(builds[k]?.sets ?? {}) as ArtifactSetKey[]
      )
      const shared = [...space.four, ...space.two].filter(teamSet)
      const keptFour = new Set<ArtifactSetKey>([
        ...contendersOf(four, QUICK_FOUR),
        ...held,
        ...shared,
        ...space.four.filter((k) => k === 'TheExile'),
        ...changesSkills,
      ])
      const keptTwo = new Set([
        ...classes
          .slice(0, QUICK_TWO_CLASSES)
          .flatMap((c) => c.sets.slice(0, 2)),
        ...held,
        ...shared,
      ])
      spaces.set(ck, {
        ...space,
        weapons: space.weapons.filter((w) => keptWeapons.has(weaponId(w))),
        four: space.four.filter((k) => keptFour.has(k)),
        two: space.two.filter((k) => keptTwo.has(k)),
      })
      screenedOut[ck] = {
        weapons: space.weapons.filter((w) => !keptWeapons.has(weaponId(w))),
        sets: [...new Set([...space.four, ...space.two])].filter(
          (k) => !keptFour.has(k) && !keptTwo.has(k)
        ),
      }
    }
  }
  /**
   * Whether the builds as they are leave an ER target short, with a Favonius held: its holder's
   * CRIT moves the targets (`filtersFor`), so a build a round took on can leave itself or a
   * teammate short. With the ER calculator a member's problem checks every member's target.
   */
  const shortOfEr = async () => {
    if (
      !calculator.value ||
      !Object.values(builds).some((b) => isFavonius(b?.weapon.key))
    )
      return false
    const ck = optimized.find(
      ({ characterKey: k }) =>
        builds[k] && (!refitted || refitted.has(k)) && !keptMembers.has(k)
    )?.characterKey
    if (!ck) return false
    const problem = await problemFor(ck, builds[ck]!.weapon, builds)
    return (
      !!problem &&
      scoreOf(problem, kqmValues(builds[ck]!)).deficit > DEFICIT_TOL
    )
  }
  /**
   * Rounds `first` to `last` at most, until one changes no build; past `last`, while the builds a
   * round changed are short of an ER target (`shortOfEr`), `CRIT_ROUNDS` more at most
   */
  const descend = async (first: number, last: number) => {
    let end = last
    for (let round = first; round <= end; round++) {
      descent.rounds = round
      let changed = false
      for (const [i, m] of optimized.entries()) {
        const ck = m.characterKey
        // (members refitted or kept: the others keep their builds)
        if ((refitted && !refitted.has(ck)) || keptMembers.has(ck)) continue
        const first = round === 1
        progress.begin(
          first ? 'find' : 'improve',
          (first ? 1 : progress.checking() ? 4 : 2) * steps - i
        )
        const turn = {
          characterKey: ck,
          ...(first && {
            found: optimized.slice(0, i).map((m) => m.characterKey),
          }),
        }
        await progress.report(turn)
        if (isCancelled()) throw new TeamOptCancelled()
        const known =
          settled[ck] !== undefined &&
          optimized.every(
            ({ characterKey: other }) =>
              other === ck || (lastChange[other] ?? 0) <= settled[ck]!
          )
        if (
          known &&
          weaponsFor(ck, builds).some((w) => w.key === builds[ck]!.weapon.key)
        )
          continue
        const before = builds[ck]!
        const problem = await problemFor(ck, before.weapon, builds)
        // (a one-copy weapon another member has: any allowed build replaces it)
        const conflict = !weaponsFor(ck, builds).some(
          (w) => w.key === before.weapon.key
        )
        const beforeScore =
          problem && !conflict ? scoreOf(problem, kqmValues(before)) : undefined
        // (from the second round, when builds mostly stay: see `prebuild`)
        const next = optimized[(i + 1) % steps].characterKey
        const best = await memberStep(
          ck,
          builds,
          problem,
          (of, done, total) => {
            const part = done / Math.max(1, total)
            void progress.report(
              { ...turn, count: { of, done, total } },
              of === 'weapons'
                ? WEAPONS_SHARE * part
                : WEAPONS_SHARE + (1 - WEAPONS_SHARE) * part
            )
          },
          round > 1 && next !== ck ? prebuild(next, builds) : undefined
        )
        const taken =
          best && (!beforeScore || better(best.score, beforeScore))
            ? best
            : undefined
        if (taken) builds[ck] = taken.build
        const score = taken?.score ?? beforeScore
        if (score) {
          descent.lastDescendScore = score
          noteScore(ck, score)
        }
        if (taken && buildId(taken.build) !== buildId(before)) {
          changed = true
          lastChange[ck] = ++descent.changes
          delete settled[ck]
        } else settled[ck] = descent.changes
      }
      if (quick && !narrowed.value) await narrowToContenders()
      if (!changed) break
      if (round === end && end < last + CRIT_ROUNDS && (await shortOfEr()))
        end++
    }
  }

  /** Each ranked member's rankings: each list varies one item, the rest of the team fixed */
  const rankAll = async () => {
    // Each list varies one item; the selected weapon/set and every teammate stay fixed. The
    // members are ranked together, their searches in the workers.
    // The options ranked (every set with the member's weapon, every weapon with its sets), all
    // known before any is searched: the count's total stays. A weapon's weighs more in the
    // progress (`WEAPON_OPTION`).
    const count = { done: 0, total: 0, weighed: 0, weight: 0 }
    progress.begin('rank', progress.checking() ? 4 : 1)
    const reportRanking = () =>
      progress.report(
        { count: { of: 'options', done: count.done, total: count.total } },
        (OPTIONS_SHARE * count.weighed) / Math.max(1, count.weight)
      )
    const optionDone = (weight: number) => {
      count.done++
      count.weighed += weight
      return reportRanking()
    }
    const plans = new Map<
      CharacterKey,
      {
        problem: Problem
        allSets: KqmSets[]
        weapons: KqmWeapon[]
        /** where `weapons`' comparison-only ones start */
        compareFrom: number
      }
    >()
    const chosen = await Promise.all(
      rankedMembers.map(({ characterKey: ck }) =>
        problemFor(ck, builds[ck]!.weapon, builds)
      )
    )
    for (const [i, { characterKey: ck }] of rankedMembers.entries()) {
      await tick()
      const best = builds[ck]!
      const problem = chosen[i]
      if (!problem) continue
      const allSets = setCombos(problem, spaces.get(ck)!, best)
      if (!allSets.some((sets) => kqmSetsId(sets) === kqmSetsId(best.sets)))
        allSets.push(best.sets)
      const own = weaponsFor(ck, builds)
      // (then each weapon at the other refinements ticked for its group: compared, never built)
      const compared = own.flatMap((w) =>
        kqmCompareRefinements(w.key, kqm).map((refinement) => ({
          key: w.key,
          refinement,
        }))
      )
      const weapons = [...own, ...compared]
      plans.set(ck, { problem, allSets, weapons, compareFrom: own.length })
      count.total += allSets.length + weapons.length
      count.weight += allSets.length + WEAPON_OPTION * weapons.length
    }
    await reportRanking()
    const rankMember = async (
      ck: CharacterKey
    ): Promise<KqmRanking | undefined> => {
      const best = builds[ck]!
      const plan = plans.get(ck)
      if (!plan) return undefined
      const { problem, allSets, weapons, compareFrom } = plan
      // An option misses its requirements when it misses one the chosen build meets, or is further
      // from them in all; its shortfalls are the ones it misses by more than the chosen build
      const { total, cons: chosenCons } = problem.run(kqmValues(best))
      const missedBy = (value: number, min: number) =>
        value >= min ? 0 : (min - (value || 0)) / Math.max(Math.abs(min), 1e-9)
      const chosenMissed = problem.mins.map((min, j) =>
        missedBy(chosenCons[j], min)
      )
      const chosen = {
        total,
        deficit: chosenMissed.reduce((sum, miss) => sum + miss, 0),
      }
      const meetsAsChosen = (score: Score) =>
        score.deficit <= chosen.deficit + DEFICIT_TOL
      // (the rounds keep a build that a search from scratch may not find again: the row with the
      // member's own weapon and sets is that build then, never a worse one)
      const keptIfBetter = <T extends { build: KqmBuild; score: Score }>(
        top: T | undefined
      ) =>
        top &&
        top.build.weapon.key === best.weapon.key &&
        top.build.weapon.refinement === best.weapon.refinement &&
        kqmSetsId(top.build.sets) === kqmSetsId(best.sets) &&
        better(chosen, top.score)
          ? { build: best, score: chosen }
          : top
      const option = (
        r: {
          build: KqmBuild
          score: Score
          team?: Partial<Record<CharacterKey, KqmBuild>>
        },
        /** Its problem (with the teammates searched again for it, when it has some) */
        own: Problem | undefined
      ): KqmOption => {
        const cons = own?.run(kqmValues(r.build)).cons ?? []
        const worse = (own?.mins ?? []).flatMap((min, j) =>
          missedBy(cons[j], min) <= (chosenMissed[j] ?? 0) + DEFICIT_TOL
            ? []
            : [{ j, path: own!.paths[j], value: cons[j], min }]
        )
        const shortfalls = worse.map(({ j, path, value, min }) => ({
          characterKey: own!.members[j],
          path,
          value,
          min,
        }))
        const unmet =
          !meetsAsChosen(r.score) ||
          worse.some(({ j }) => chosenMissed[j] === 0)
        const team = r.team && Object.keys(r.team).length ? r.team : undefined
        return {
          ...r.build,
          total: r.score.total,
          unmet,
          ...(unmet && { shortfalls }),
          ...(team && { team }),
        }
      }
      // (a set's option is done when its search is)
      const setsSearched: Counter = {
        done: 0,
        total: 0,
        onDone: () => void optionDone(1),
      }
      const bySetsFound = searchArtifacts(ck, best.weapon, builds, {
        setsList: allSets,
        setsKept: allSets.length,
        counter: setsSearched,
      })
      bySetsFound.catch(() => undefined)
      type WeaponFound = {
        build: KqmBuild
        score: Score
        problem?: Problem
        team?: Partial<Record<CharacterKey, KqmBuild>>
        rough?: true
      }
      const roughly: Roughly = { [ck]: { weapon: true, sets: true } }
      // Rank weapons with bounded concurrency per member (all 4 members run in parallel) so
      // builders stay busy without queueing dozens of cloned attack payloads at once.
      const RANK_WEAPON_CONCURRENCY = 2
      const byWeaponResults: (WeaponFound | undefined)[] = new Array(
        weapons.length
      )
      let nextWeapon = 0
      const rankWeaponWorker = async () => {
        while (nextWeapon < weapons.length) {
          const idx = nextWeapon++
          await tick()
          const weapon = weapons[idx]
          const search = (roughly?: Roughly) =>
            searchArtifacts(ck, weapon, builds, {
              setsList: [best.sets],
              setsKept: 1,
              roughly,
            })
          const [top] = await judgeRough(
            ck,
            await search({ [ck]: { weapon: true } }),
            async () => (await search())[0],
            chosen
          )
          // (a weapon that changes a teammate's ER requirement: with that teammate's artifacts
          // searched again)
          const withTeam =
            top &&
            (await settleTeammates(ck, top.build, builds, { rough: top.rough }))
          if (withTeam && top.rough)
            withTeam.score = {
              ...withTeam.score,
              total:
                withTeam.score.total * (ownPlays.factor(ck, top.build) ?? 1),
            }
          byWeaponResults[idx] = withTeam ? { ...top, ...withTeam } : top
          await optionDone(WEAPON_OPTION)
        }
      }
      const byWeaponAll = Promise.all(
        Array.from(
          { length: Math.min(RANK_WEAPON_CONCURRENCY, weapons.length) },
          rankWeaponWorker
        )
      )
      byWeaponAll.catch(() => undefined)
      // (an option with teammates searched again builds its own problem: one at a time, the
      // page drawn between them)
      const optionsOf = async (
        found: readonly (WeaponFound | undefined)[],
        weapons = false
      ) => {
        // Bounded prefetch window ahead of the loop: keeps builders busy without queueing all at once.
        const PREFETCH = 8
        const problems: (Promise<Problem | undefined> | undefined)[] = []
        const enqueueOption = (index: number) => {
          if (index >= found.length) return
          const top = found[index]
          if (!top || (!weapons && !top.team)) return
          const p = problemFor(
            ck,
            top.build.weapon,
            {
              ...builds,
              ...top.team,
              [ck]: { ...best, sets: top.build.sets },
            },
            { roughly: top.rough && roughly }
          )
          p.catch(() => undefined)
          problems[index] = p
        }
        for (let k = 0; k < Math.min(PREFETCH, found.length); k++)
          enqueueOption(k)
        const options: KqmOption[] = []
        for (const [i, top] of found.entries()) {
          if (top) {
            const own =
              weapons || top.team ? await problems[i] : (top.problem ?? problem)
            problems[i] = undefined
            enqueueOption(i + PREFETCH)
            await tick()
            const made = option(top, own)
            if (top.rough) roughOptions.add(made)
            if (weapons && i >= compareFrom) made.compare = true
            options.push(made)
          } else {
            enqueueOption(i + PREFETCH)
          }
        }
        return options
      }
      const roughOptions = new Set<KqmOption>()
      const settledSets: WeaponFound[] = []
      for (const top of await bySetsFound) {
        // (a set that changes the play changes what the teammates need)
        const withTeam = await settleTeammates(ck, top.build, builds, {
          rough: top.rough,
        })
        settledSets.push(withTeam ? { ...top, ...withTeam } : top)
      }
      const bySets = await optionsOf(settledSets.map(keptIfBetter))
      // (sets with no search to wait for: done too)
      for (let n = setsSearched.done; n < allSets.length; n++) optionDone(1)
      await byWeaponAll
      const byWeapon = await optionsOf(byWeaponResults.map(keptIfBetter), true)
      const withCatchUp = async (options: KqmOption[]) => {
        options.sort(optionOrder)
        // (every option against the ranking's best: one measure that reads the same on every row)
        const best = options[0]
        for (let i = 1; i < options.length; i++) {
          await tick()
          const current = options[i]
          if (!best || current.unmet || best.unmet) continue
          const rough = roughOptions.has(current)
          const factor = rough ? (ownPlays.factor(ck, current) ?? 1) : 1
          const own = await problemFor(
            ck,
            current.weapon,
            {
              ...builds,
              ...current.team,
              [ck]: { ...builds[ck]!, sets: current.sets },
            },
            { roughly: rough ? roughly : undefined }
          )
          if (!own) continue
          current.behind = estimateKqmCatchUp(current, best.total, (values) => {
            const score = scoreOf(own, values)
            return {
              total: score.total * factor,
              valid: meetsAsChosen(score),
            }
          })
        }
        return options
      }
      return {
        sets: await withCatchUp(bySets),
        weapons: await withCatchUp(byWeapon),
      }
    }
    const ranked = await Promise.all(
      rankedMembers.map((m) => rankMember(m.characterKey))
    )
    for (const [i, m] of rankedMembers.entries())
      if (ranked[i]) rankings[m.characterKey] = ranked[i]
  }

  return {
    descend,
    rankAll,
  }
}

export type KqmRunRounds = ReturnType<typeof createKqmRunRounds>
