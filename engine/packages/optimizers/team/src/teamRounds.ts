import { notEmpty } from '@genshin-optimizer/common/util'
import { teamOptWeaponCandidates } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { yieldBetweenSteps } from './pageTurns'
import { seedBuild } from './prefilter'
import { teamOptScreen } from './searchSizes'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptShortfall,
  TeamOptSolveInput,
  TeamOptSolver,
  TeamOptStep,
} from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import type { Problem, TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { beatOf, buildsOf, copyState, teamOptPool } from './teamState'
import type { TeamSteps } from './teamSteps'

/**
 * Quick searches a member's weapon in full when a climb with it from the member's build (one slot
 * changed at a time) reaches within this share of the best weapon's climb, or ranks among the
 * first `SCREEN_KEEP`; only for pools of at least this many builds (smaller searches are quick as
 * they are)
 */
const SCREEN_SHARE = 0.05

const SCREEN_KEEP = 3

/** A run's rounds over the members, then the exchanges between them; once more without provisional takes when those left the team worse */
export function createTeamRounds(
  setup: TeamSetup,
  steps: TeamSteps,
  {
    database,
    isCancelled,
    maxExchanges,
    maxRounds,
    onStep,
    parallelWeaponSolves,
    skipProvisional,
    teamOpt,
    weaponFilter,
  }: {
    database: OptimizeTeamRequest['database']
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    maxExchanges: NonNullable<OptimizeTeamRequest['maxExchanges']>
    maxRounds: NonNullable<OptimizeTeamRequest['maxRounds']>
    onStep: OptimizeTeamRequest['onStep']
    parallelWeaponSolves: NonNullable<
      OptimizeTeamRequest['parallelWeaponSolves']
    >
    skipProvisional: OptimizeTeamRequest['skipProvisional']
    teamOpt: OptimizeTeamRequest['teamOpt']
    weaponFilter: OptimizeTeamRequest['weaponFilter']
  }
) {
  const {
    allArts,
    artsIn,
    breaksSetRules,
    currentIn,
    evaluateIn,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    playKeyIn,
    problemIn,
    requirementsFor,
    solve,
    statFilters,
    state,
    teamLocations,
    useContext,
    weaponsIn,
  } = setup
  const {
    assign,
    belowMinimumsIn,
    ceilingsIn,
    estimateIn,
    exchangeIn,
    isFull,
    minimumNotes,
    minimumsIn,
    noteMinimums,
    prefilterProblem,
    reoptimizeIn,
    repairIn,
  } = steps

  let rounds = 0
  let exchanges = 0
  /**
   * In the first round, the members not optimized yet hold their builds and weapons only
   * provisionally (`provisional`): the bigger damage dealers before them may take any of those.
   * Without it, every member keeps what it has until its turn, and each step only adds damage.
   */
  let provisional = !skipProvisional
  const runRounds = async ({
    limit = maxRounds,
    exchangeLimit = maxExchanges,
    setSwap,
    stopIf,
  }: {
    limit?: number
    exchangeLimit?: number
    setSwap?: boolean
    stopIf?: () => boolean
  } = {}) => {
    const optimizedOnce = new Set<CharacterKey>()
    /**
     * What each member's last step decided on (the team it left, the members optimized by then)
     * and the play it scored the team on
     */
    const leftAt = new Map<CharacterKey, { team: string; play: string }>()
    const teamNow = () =>
      JSON.stringify([state.builds, state.weaponIds, [...optimizedOnce].sort()])
    let repairRoundTried = false
    const stepExtra = setSwap ? { setSwap: true } : undefined
    const totalMax = Math.max(maxRounds, rounds + limit)
    for (let passRound = 1; passRound <= limit && order.length; passRound++) {
      const round = ++rounds
      // (the play's stat-driven effects with the builds the last round left: a round with no
      // change then scores the team as its replay does)
      if (passRound > 1) useContext(state)
      let changed = false
      // When a member still misses a requirement after everyone has had a turn, run the repair
      // round lowest-DPS first so supports take energy weapons before the main carry does.
      const repairing = passRound > 1 && belowMinimumsIn(state).length > 0
      const roundOrder = repairing ? [...order].reverse() : order
      for (const [i, member] of roundOrder.entries()) {
        const { characterKey } = member
        const step: TeamOptStep = {
          round,
          maxRounds: totalMax,
          step: i + 1,
          steps: order.length,
          characterKey,
          ...stepExtra,
        }
        if (isCancelled()) throw new TeamOptCancelled()
        // (the caller may let the page show the step before the work starts)
        await onStep?.(step)
        if (isCancelled()) throw new TeamOptCancelled()
        const optConfig = optConfigs[characterKey]
        if (!optConfig) continue
        // In the first round, the members not optimized yet only hold their current builds (and
        // weapons) provisionally: the bigger damage dealers before them may take any of those
        // (they are optimized right after, with what is left). Afterwards, everything is kept
        // until its member's turn.
        const settled = members.filter(
          (m) =>
            m.characterKey !== characterKey &&
            (passRound > 1 || !provisional || !order.slice(i).includes(m))
        )
        const taken = new Set(
          settled
            .flatMap((m) => Object.values(state.builds[m.characterKey] ?? {}))
            .filter(notEmpty)
        )
        const arts = teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          taken
        )
        const currentWeaponId = state.weaponIds[characterKey] ?? member.weaponId
        const currentWeapon = database.weapons.get(currentWeaponId)
        const allowedWeapons = weaponFilter?.[characterKey]
        // (only the play's stat-driven effects changed since its last step, with the builds it
        // settled on: its weapon stays, its artifacts are searched again. Every weapon again would
        // play and search them all once more for a share of a percent.)
        const last = leftAt.get(characterKey)
        const contextOnly =
          last?.team === teamNow() && last.play !== playKeyIn(weaponsIn(state))
        const rawWeapons =
          teamOpt.optimizeWeapons && !contextOnly
            ? teamOptWeaponCandidates(
                database,
                member,
                currentWeaponId,
                teamOpt,
                teamLocations,
                new Set(
                  settled
                    .map((m) => state.weaponIds[m.characterKey])
                    .filter(notEmpty)
                ),
                state.weaponIds
              )
            : []
        const weaponChoices = allowedWeapons
          ? rawWeapons.filter(
              (w) => w.id === currentWeaponId || allowedWeapons.has(w.id)
            )
          : rawWeapons
        if (!weaponChoices.length && currentWeapon)
          weaponChoices.push(currentWeapon)
        // A build with an empty slot (a piece went to a member optimized before) takes any full one
        const full = isFull(state, characterKey)
        // what the team's energy weapons lower each member's Energy Recharge requirement by, now
        const need = requirementsFor(weaponsIn(state)).needs
        let unmetNow: ReadonlySet<CharacterKey> | undefined
        const unmetBefore = () =>
          (unmetNow ??= new Set(
            Object.entries(evaluateIn(state)?.unmet ?? {})
              .filter(([, unmet]) => unmet?.length)
              .map(([key]) => key as CharacterKey)
          ))
        /** What a new build must beat: the current one, then the best found so far */
        let floor = Number.NEGATIVE_INFINITY
        let bestRepairCount = 0
        let best:
          | {
              value: number
              artifactIds?: string[]
              weaponId: string
              /** The team once the members its energy weapon affects are re-optimized */
              next?: TeamState
            }
          | undefined
        // Every candidate weapon's problem, compiled once (cheap next to a solve), and what the
        // member's current build is worth with it, when that team is one it can have as it is (its
        // own and the others' requirements met). The best of those is a floor for every weapon's
        // solve, so each solve only looks above the best team known; a weapon change alone is a
        // result too. The strongest weapons go first; on a tie the current one stays.
        const candidates: {
          weapon: ICachedWeapon
          problem: ReturnType<typeof problemIn>
          current: number | undefined
          /** Its minimums are within reach of these pieces (else there is nothing to search) */
          reachable: boolean
        }[] = []
        const notes = new Map<string, TeamOptShortfall>()
        const hasMemberFilters = Object.values(
          statFilters[characterKey] ?? {}
        ).some((list) => list?.some((f) => !f.disabled))
        const ownArts = artsIn(state, characterKey)
        const fastCeilPool = ownArts.some((a) => !arts.includes(a))
          ? [...arts, ...ownArts]
          : arts
        for (const weapon of weaponChoices) {
          // (one problem at a time: several in a row froze a phone for a second)
          await yieldBetweenSteps()
          // Fast-reject weapons that cannot reach the member's minimums (e.g. ER) without
          // compiling the full multi-hundred-attack damage objective.
          if (hasMemberFilters && weaponChoices.length > 1) {
            const mins = minimumsIn(state, characterKey, weapon)
            const fastCeil = ceilingsIn(mins, fastCeilPool)
            if (!fastCeil.reachable) {
              noteMinimums(notes, mins, fastCeil.most)
              candidates.push({
                weapon,
                problem: undefined,
                current: undefined,
                reachable: false,
              })
              continue
            }
          }
          const problem = problemIn(state, characterKey, weapon)
          let current: number | undefined
          if (problem && full) {
            const own = currentIn(state, characterKey, problem)
            if (
              own.ok &&
              ![...problem.unmetOthers].some((key) => !unmetBefore().has(key))
            )
              current = own.value
          }
          const ceilings = problem && ceilingsIn(problem.constraints, arts)
          if (problem && ceilings)
            noteMinimums(notes, problem.constraints, ceilings.most)
          candidates.push({
            weapon,
            problem,
            current,
            reachable: !!ceilings?.reachable,
          })
        }
        if (!contextOnly) minimumNotes.set(characterKey, notes)
        const currentOf = (c: (typeof candidates)[number]) =>
          c.current ?? Number.NEGATIVE_INFINITY
        candidates.sort(
          (a, b) =>
            currentOf(b) - currentOf(a) ||
            Number(b.weapon.id === currentWeaponId) -
              Number(a.weapon.id === currentWeaponId)
        )
        const ownValue = candidates.find(
          (c) => c.weapon.id === currentWeaponId
        )?.current
        const top = candidates[0]
        if (top?.current !== undefined) {
          floor = top.current
          // another weapon with the same build: worth it only for a real gain over keeping its own
          if (
            top.weapon.id !== currentWeaponId &&
            (ownValue === undefined || top.current >= beatOf(ownValue))
          )
            best = { value: top.current, weaponId: top.weapon.id }
        }
        /**
         * A candidate weapon's place in the loop: none (it breaks a requirement), solved with the
         * members whose Energy Recharge requirement it changes (`affected`), or solved on its own
         */
        const plan = (c: (typeof candidates)[number]) => {
          const { weapon, problem } = c
          if (!problem || !c.reachable) return undefined
          // The other members whose Energy Recharge requirement this weapon changes (it is an
          // energy weapon, or it replaces one)
          const needWith = requirementsFor(
            weaponsIn(state, characterKey, weapon)
          ).needs
          const changes = members.filter(
            (m) =>
              !m.isTc &&
              m.characterKey !== characterKey &&
              needWith[m.characterKey] !== need[m.characterKey]
          )
          // a kept member's build stays as it is: the weapon must not break its requirement
          if (
            changes.some(
              (m) =>
                !order.includes(m) &&
                problem.unmetOthers.has(m.characterKey) &&
                !unmetBefore().has(m.characterKey)
            )
          )
            return undefined
          const affected = order.filter((m) => changes.includes(m))
          // a weapon that leaves another member's requirement unmet (one it met) is not one, unless
          // that member is re-optimized with it below (the energy it gives changes the requirement)
          if (
            [...problem.unmetOthers].some(
              (key) =>
                !unmetBefore().has(key) &&
                !affected.some((m) => m.characterKey === key)
            )
          )
            return undefined
          return { problem, needWith, affected }
        }
        const plans = candidates.map(plan)
        /** Whether a weapon only raises teammates' Energy Recharge requirements */
        const raisesOthers = ({
          affected,
          needWith,
        }: NonNullable<(typeof plans)[number]>) =>
          affected.length > 0 &&
          !affected.some(
            (m) => (needWith[m.characterKey] ?? 0) < (need[m.characterKey] ?? 0)
          )
        // Quick: only the weapons worth it are searched in full (`SCREEN_SHARE`); an energy weapon
        // counts what the teammates whose requirement it lowers gain too
        if (
          !teamOpt.fullSearch &&
          plans.filter(notEmpty).length > SCREEN_KEEP &&
          buildsOf(arts) >=
            (optimizerGpuSupported()
              ? teamOptScreen.fromBuilds
              : teamOptScreen.fromBuildsCpu)
        ) {
          // (a good build found fast for the first weapon: the climbs start from it too, as the
          // member's own build may be far from its best)
          const first = plans.find(notEmpty)
          const seed =
            first &&
            (await seedBuild(
              prefilterProblem(characterKey, arts, first.problem)
            ))
          const starts = seed
            ? [
                allArtifactSlotKeys.map((slotKey) =>
                  seed.arts.find((art) => art.slotKey === slotKey)
                ),
              ]
            : []
          const estimates: number[] = []
          for (const [w, p] of plans.entries()) {
            if (!p) continue
            if (isCancelled()) throw new TeamOptCancelled()
            await yieldBetweenSteps()
            const lowered = p.affected.filter(
              (m) =>
                (p.needWith[m.characterKey] ?? 0) < (need[m.characterKey] ?? 0)
            )
            estimates[w] = await estimateIn(
              state,
              member,
              candidates[w].weapon,
              p.problem,
              arts,
              lowered,
              starts
            )
          }
          const ranked = (raising: boolean) =>
            plans
              .flatMap((p, w) =>
                p &&
                Number.isFinite(estimates[w]) &&
                raisesOthers(p) === raising
                  ? [w]
                  : []
              )
              .sort((a, b) => estimates[b] - estimates[a])
          const below = (w: number, top: number) =>
            estimates[w] < top - Math.abs(top) * SCREEN_SHARE
          const drop = (w: number) => {
            plans[w] = undefined
          }
          const comparable = ranked(false)
          const top = comparable.length ? estimates[comparable[0]] : Number.NaN
          for (const [rank, w] of comparable.entries())
            if (
              rank >= SCREEN_KEEP &&
              candidates[w].weapon.id !== currentWeaponId &&
              !plans[w]?.affected.some(
                ({ characterKey: key }) =>
                  unmetBefore().has(key) &&
                  (plans[w]?.needWith[key] ?? 0) < (need[key] ?? 0)
              ) &&
              below(w, top)
            )
              drop(w)
          // (one that raises teammates' requirements counts them as met: held to the others' best
          // too, and ranked among its kind)
          const raising = ranked(true)
          const topRaising = raising.length ? estimates[raising[0]] : Number.NaN
          for (const [rank, w] of raising.entries())
            if (below(w, top) || (rank >= SCREEN_KEEP && below(w, topRaising)))
              drop(w)
        }
        // only a build that beats the floor is of interest: it also prunes the search
        const inputFor = (
          { objective, constraints }: Problem,
          beat: number
        ): TeamOptSolveInput => ({
          characterKey,
          arts,
          objective,
          constraints: Number.isFinite(beat)
            ? [...constraints, { value: objective, min: beat }]
            : constraints,
          exclusion: optConfig.artSetExclusion,
          mainStatAssumptionLevel,
        })
        // The next weapons solved on their own start early, above the floor known then: a floor
        // only prunes, so each finds what it would have found later, and is then held to the
        // floor reached by its turn (as when solved one after another). Scan past screened-out
        // weapons so Quick mode actually keeps `parallel` solves overlapped.
        const parallel = optimizerGpuSupported() ? parallelWeaponSolves : 1
        const early = new Map<number, ReturnType<TeamOptSolver>>()
        const startEarly = (from: number) => {
          for (
            let j = from + 1;
            j < candidates.length && early.size < parallel - 1;
            j++
          ) {
            const p = plans[j]
            if (!p || p.affected.length || early.has(j)) continue
            const solving = solve(inputFor(p.problem, beatOf(floor)))
            // (a run cancelled meanwhile stops it: nobody waits for it then)
            solving.catch(() => {})
            early.set(j, solving)
          }
        }
        // (progress counts the weapons searched)
        const searched = plans.filter(notEmpty).length
        let searching = 0
        for (const [w, { weapon }] of candidates.entries()) {
          if (isCancelled()) throw new TeamOptCancelled()
          const p = plans[w]
          if (!p) continue
          searching++
          const weaponStep: TeamOptStep =
            searched > 1
              ? { ...step, weapon: searching, weapons: searched }
              : step
          if (searched > 1) await onStep?.(weaponStep)
          const { problem, needWith, affected } = p
          const beat = beatOf(floor)
          const input = inputFor(problem, beat)
          if (affected.length) {
            // What the weapon is worth to the team is known once the members whose requirement it
            // changes are re-optimized with it, along with this one (in order, each taking what it
            // needs first). When they only lose, this member must first beat the floor on its own.
            const gains = affected.some(
              (m) =>
                (needWith[m.characterKey] ?? 0) < (need[m.characterKey] ?? 0)
            )
            if (!gains && Number.isFinite(beat) && !(await solve(input)))
              continue
            if (isCancelled()) throw new TeamOptCancelled()
            const next = copyState(state)
            assign(next, member, undefined, weapon.id)
            const reoptimized = await reoptimizeIn(
              next,
              order.filter((m) => m === member || affected.includes(m)),
              passRound === 1 && provisional
                ? order.slice(i + 1).filter((m) => !affected.includes(m))
                : [],
              unmetBefore(),
              (other) =>
                onStep?.(
                  other === member
                    ? weaponStep
                    : { ...weaponStep, energyFor: other.characterKey }
                )
            )
            const evaluation = reoptimized && evaluateIn(reoptimized)
            if (
              !evaluation ||
              members.some(
                (m) =>
                  evaluation.unmet[m.characterKey]?.length &&
                  !unmetBefore().has(m.characterKey)
              )
            )
              continue
            // An energy weapon can make a teammate's build viable even when the
            // team deals less damage. Keep that repair ahead of damage gains,
            // but only for teammates that already had a turn to meet their own
            // requirements (so an unoptimized starting build never forces the
            // main carry onto an energy weapon in round 1).
            const repaired = order.filter(
              (m) =>
                m !== member &&
                optimizedOnce.has(m.characterKey) &&
                unmetBefore().has(m.characterKey) &&
                !evaluation.unmet[m.characterKey]?.length
            ).length
            if (repaired && breaksSetRules(state, next)) continue
            if (
              (repaired === bestRepairCount && evaluation.total >= beat) ||
              repaired > bestRepairCount
            ) {
              bestRepairCount = repaired
              best = { value: evaluation.total, weaponId: weapon.id, next }
              floor = evaluation.total
            }
            continue
          }
          if (bestRepairCount) continue
          const current = early.get(w) ?? solve(input)
          early.delete(w)
          startEarly(w)
          const result = await current
          if (isCancelled()) throw new TeamOptCancelled()
          if (result && result.value >= beat) {
            best = { ...result, weaponId: weapon.id }
            floor = Math.max(floor, result.value)
          }
        }
        // (solves started early for weapons a repair then left out: done before the next member's,
        // which would wait behind them for the GPU)
        await Promise.allSettled(early.values())
        if (isCancelled()) throw new TeamOptCancelled()
        // (no build reaches its minimums, whatever the weapon: it keeps what it has; a repair may
        // free the pieces that do, else the run stops below them)
        if (best) {
          if (best.next) {
            state.builds = best.next.builds
            state.weaponIds = best.next.weaponIds
          } else assign(state, member, best.artifactIds, best.weaponId)
          changed = true
        }
        optimizedOnce.add(characterKey)
        leftAt.set(characterKey, {
          team: teamNow(),
          play: playKeyIn(weaponsIn(state)),
        })
      }
      // a member left outside its set rules takes the pieces it needs from the others
      if (order.length > 1 && (await repairIn(state, round, stepExtra)))
        changed = true
      if (stopIf?.()) break
      // once the members' own steps settle: the exchanges between members (up to exchangeLimit)
      if (!changed && exchanges < exchangeLimit && order.length > 1) {
        exchanges++
        changed = await exchangeIn(state, round, stepExtra)
      }
      if (!changed) {
        if (belowMinimumsIn(state).length && !repairRoundTried) {
          repairRoundTried = true
          continue
        }
        break
      }
      if (stopIf?.()) break
    }
  }
  const rerunWithoutProvisional = async (
    options?: Parameters<typeof runRounds>[0]
  ) => {
    provisional = false
    exchanges = 0
    await runRounds(options)
  }
  const roundsRun = () => rounds

  return {
    rerunWithoutProvisional,
    roundsRun,
    runRounds,
  }
}

export type TeamRounds = ReturnType<typeof createTeamRounds>
