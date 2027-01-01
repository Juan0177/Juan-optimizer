import { isFavonius } from '@genshin-optimizer/engine/energy'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  compareScores,
  DEFICIT_TOL,
  scoreOf,
  yieldTask,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import { buildId, kqmSetsId, kqmValues } from './kqmArtifacts'
import type { Roughly } from './kqmOwnPlays'
import type { KqmRunCatchUp } from './kqmRunCatchUp'
import { createKqmRunContenders } from './kqmRunContenders'
import type { KqmRunProblems } from './kqmRunProblems'
import type { Counter, FoundBuild, KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling } from './kqmRunSettling'
import { createProblemScreener, setCombos } from './kqmScreen'
import {
  CRIT_ROUNDS,
  WEAPON_OPTION,
  WEAPONS_SEARCHED,
  weaponScreen,
} from './kqmSearchSizes'
import type { Problem, Score } from './kqmSpace'
import { better } from './kqmSpace'
import { runBounded } from './kqmTasks'
import type { KqmBuild, KqmOption, KqmRanking, KqmWeapon } from './kqmTypes'
import { kqmCompareRefinements } from './kqmWeapons'

/** Trying the weapons' share of a member's search (a problem is built for each), by its time */
const WEAPONS_SHARE = 0.85
/** Searching the options' share of the rankings, by its time; then their rows are worked out */
const OPTIONS_SHARE = 0.85

/**
 * The run's rounds: a member's step (its best weapon and sets among the others' builds), the
 * descent over rounds until nothing changes, and the rankings of every option
 */
export function createKqmRunRounds(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  runSearches: KqmRunSearches,
  { settleShort, settleTeammates, teamScore }: KqmRunSettling,
  { asWorn, roughRows, withCatchUp }: KqmRunCatchUp,
  {
    isCancelled,
    playAhead,
  }: {
    isCancelled: NonNullable<KqmRunRequest['isCancelled']>
    /** A replay follows the rounds: the builds as they are, played meanwhile */
    playAhead?: () => void
  }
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
    effort,
    judgeRough,
    lastChange,
    narrowed,
    noteScore,
    ownPlays,
    problemFor,
    progress,
    rankings,
    searchArtifacts,
    searchWith,
    settled,
    soFar,
    weaponScreens,
  } = runSearches
  const { narrowToContenders, widen } = createKqmRunContenders(
    runSettings,
    runProblems,
    runSearches
  )

  /** Score every weapon with the current sets, then search sets for the finalists. */
  const memberStep = async (
    ck: CharacterKey,
    state: Partial<Record<CharacterKey, KqmBuild>>,
    currentProblem: Promise<Problem | undefined>,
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
      const own = await currentProblem
      if (!own) return undefined
      return (
        await searchWith(ck, current.weapon, state, own, {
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
      effort.settling && !narrowed.value ? [] : undefined
    // Keep a bounded prefetch window ahead of the loop so builder workers stay saturated
    // without queueing dozens of cloned `problemSettings.attacks` payloads in memory at once.
    const PREFETCH = 8
    const problems: (Promise<Problem | undefined> | undefined)[] = []
    const order = allowed.map((_, i) => i)
    const resetHeld = (build: KqmBuild | undefined) =>
      build && isSacrificialWeapon(build.weapon.key)
    const overlap =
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
      const factor = ownPlays.factor(ck, { weapon }, state) ?? 1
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
    await Promise.race([whileSearching?.(() => finished) ?? all, all])
    const results = await all
    ownPlays.takeIn()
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
      state,
      [...tops.values()],
      async ({ build: { weapon, sets } }) =>
        (
          await searchArtifacts(ck, weapon, state, {
            setsList: [sets],
            setsKept: 1,
            itself: 'gear',
          })
        )[0]
    )
    ownPlays.takeIn()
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
  /**
   * Whether the builds as they are leave an ER target short, with a Favonius held: its holder's
   * CRIT moves the targets (`filtersFor`), so a build a round took on can leave itself or a
   * teammate short.
   */
  const shortOfEr = async () =>
    !!calculator.value &&
    Object.values(builds).some((b) => isFavonius(b?.weapon.key)) &&
    ((await teamScore(builds))?.deficit ?? 0) > DEFICIT_TOL
  /** Whether `ck` has chosen its build with the others' as they are */
  const hasChosen = (ck: CharacterKey) =>
    settled[ck] !== undefined &&
    optimized.every(
      ({ characterKey: other }) =>
        other === ck || (lastChange[other] ?? 0) <= settled[ck]!
    )
  /**
   * Rounds `first` to `last` at most, until one changes no build; past `last`, while the builds a
   * round changed are short of an ER target (`shortOfEr`), `CRIT_ROUNDS` more at most. From the
   * second one a member who is short goes first: the first one would make up for it otherwise, often
   * with a weapon that costs the team far more.
   * `afterFirst`: after round 1, when it changed builds
   */
  const descend = async (
    first: number,
    last: number,
    afterFirst?: () => Promise<unknown>
  ) => {
    let end = last
    for (let round = first; round <= end; round++) {
      descent.rounds = round
      // (each builder takes in a new play before its first problem: the next ones along with it)
      const [{ characterKey: starts }] = optimized
      let started = false
      if (round > 1 && !hasChosen(starts))
        void prebuild(starts, builds)(() => started)
      const short = round > 1 ? await settleShort() : []
      started = true
      const turns = [
        ...optimized.filter((m) => short.includes(m.characterKey)),
        ...optimized.filter((m) => !short.includes(m.characterKey)),
      ]
      let changed = false
      for (const [i, m] of turns.entries()) {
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
            found: turns.slice(0, i).map((m) => m.characterKey),
          }),
        }
        await progress.report(turn)
        if (isCancelled()) throw new TeamOptCancelled()
        if (
          hasChosen(ck) &&
          weaponsFor(ck, builds).some((w) => w.key === builds[ck]!.weapon.key)
        )
          continue
        // (the last one seldom changes its build again)
        if (round > 1 && i === turns.length - 1) playAhead?.()
        const before = builds[ck]!
        const own = problemFor(ck, before.weapon, builds)
        own.catch(() => undefined)
        // (from the second round, when builds mostly stay: see `prebuild`)
        const next = turns[(i + 1) % steps].characterKey
        const best = await memberStep(
          ck,
          builds,
          own,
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
        const problem = await own
        // (a one-copy weapon another member has: any allowed build replaces it)
        const conflict = !weaponsFor(ck, builds).some(
          (w) => w.key === before.weapon.key
        )
        const beforeScore =
          problem && !conflict ? scoreOf(problem, kqmValues(before)) : undefined
        // (where its search starts is no build to keep: without rolls a Favonius holder can ask
        // less Energy Recharge of the team than any build of it)
        const isStart = !Object.keys(before.rolls).length
        const taken =
          best && (isStart || !beforeScore || better(best.score, beforeScore))
            ? best
            : undefined
        if (taken) builds[ck] = taken.build
        const score = taken?.score ?? beforeScore
        if (score) {
          descent.lastDescendScore = score
          descent.lastDescendOf = problem && { problem, build: builds[ck]! }
          noteScore(ck, score)
        }
        if (taken && buildId(taken.build) !== buildId(before)) {
          changed = true
          lastChange[ck] = ++descent.changes
          delete settled[ck]
        } else settled[ck] = descent.changes
      }
      if (effort.settling && !narrowed.value) await narrowToContenders()
      if (!changed) break
      if (round === end && end < last + CRIT_ROUNDS && (await shortOfEr()))
        end++
      if (round === end) break
      if (round === 1 && afterFirst) await afterFirst()
      else playAhead?.()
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
      // (while it settles, the rankings are there for the better teams they tell of)
      const toWin = effort.settling ? chosen : undefined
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
        every: true,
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
            builds,
            await search({ [ck]: { weapon: true } }),
            async () => (await search())[0],
            chosen
          )
          // (a weapon that changes a teammate's ER requirement: with that teammate's artifacts
          // searched again)
          const withTeam =
            top &&
            (await settleTeammates(ck, top.build, builds, {
              rough: top.rough,
              found: top,
              than: toWin,
            }))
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
              [ck]: asWorn(ck, top.build),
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
            if (top.rough) roughRows.add(made)
            if (weapons && i >= compareFrom) made.compare = true
            options.push(made)
          } else {
            enqueueOption(i + PREFETCH)
          }
        }
        return options
      }
      // (a set that changes the play changes what the teammates need)
      const settled = async (
        top: Awaited<typeof bySetsFound>[number]
      ): Promise<WeaponFound> => {
        const withTeam = await settleTeammates(ck, top.build, builds, {
          rough: top.rough,
          found: top,
          than: toWin,
        })
        return withTeam ? { ...top, ...withTeam } : top
      }
      // (in steps of their own: Safari 17 can lose the variables of a long async function)
      const rankSets = async () => {
        const found = await bySetsFound
        const all = await runBounded(
          found.map((top) => () => settled(top)),
          RANK_WEAPON_CONCURRENCY
        )
        const rows = await optionsOf(all.map(keptIfBetter))
        // (sets with no search to wait for: done too)
        for (let n = setsSearched.done; n < allSets.length; n++) optionDone(1)
        return rows
      }
      const rankWeapons = async () => {
        await byWeaponAll
        return optionsOf(byWeaponResults.map(keptIfBetter), true)
      }
      const rows = { sets: await rankSets(), weapons: await rankWeapons() }
      await withCatchUp(ck, rows.sets)
      await withCatchUp(ck, rows.weapons)
      return rows
    }
    const ranked = await Promise.all(
      rankedMembers.map((m) => rankMember(m.characterKey))
    )
    ownPlays.takeIn()
    for (const [i, m] of rankedMembers.entries())
      if (ranked[i]) rankings[m.characterKey] = ranked[i]
  }

  return {
    descend,
    rankAll,
    widen,
  }
}

export type KqmRunRounds = ReturnType<typeof createKqmRunRounds>
