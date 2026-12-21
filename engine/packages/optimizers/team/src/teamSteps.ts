import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  canWield,
  isWeaponExcludedFor,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import type { DynMinMax } from '@genshin-optimizer/gi/solver'
import { nodeRangeEvaluator } from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { dynRead, precompute } from '@genshin-optimizer/gi/wr'
import { teamOptArtValues } from './evaluate'
import { yieldBetweenSteps } from './pageTurns'
import type { PrefilterProblem } from './prefilter'
import { climbsFrom } from './prefilter'
import { meetsSetRules } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptEvaluation,
  TeamOptShortfall,
  TeamOptStep,
} from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import type { Problem, TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { beatOf, bySlot, copyState, MIN_GAIN, teamOptPool } from './teamState'

/** The search steps of a run on its setup: ranges and minimums, estimates, assignment, re-optimizing, repair and exchanges */
export function createTeamSteps(
  setup: TeamSetup,
  {
    database,
    gender,
    isCancelled,
    maxRounds,
    onStep,
    teamId,
    teamOpt,
  }: {
    database: OptimizeTeamRequest['database']
    gender: OptimizeTeamRequest['gender']
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    maxRounds: NonNullable<OptimizeTeamRequest['maxRounds']>
    onStep: OptimizeTeamRequest['onStep']
    teamId: OptimizeTeamRequest['teamId']
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  const {
    allArts,
    artsIn,
    bonusStats,
    ownBonusStats,
    breaksSetRules,
    currentIn,
    evaluateIn,
    fixedArtsIn,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    solve,
    requirementsFor,
    teamLocations,
    weaponsIn,
  } = setup

  /**
   * Each stat's range over the builds of `arts`: its lowest and highest in each slot, added up (a
   * stat a piece lacks counts as 0)
   */
  const poolRanges = new WeakMap<readonly ICachedArtifact[], DynMinMax>()
  const rangeOf = (arts: readonly ICachedArtifact[]) => {
    let ranges = poolRanges.get(arts)
    if (ranges) return ranges
    ranges = {}
    const slots = new Map<
      ArtifactSlotKey,
      {
        count: number
        stats: Record<string, { count: number; min: number; max: number }>
      }
    >()
    for (const art of arts) {
      let slot = slots.get(art.slotKey)
      if (!slot) slots.set(art.slotKey, (slot = { count: 0, stats: {} }))
      slot.count++
      const values = teamOptArtValues(art, mainStatAssumptionLevel)
      for (const key in values) {
        const v = values[key]
        const stat = (slot.stats[key] ??= { count: 0, min: v, max: v })
        stat.count++
        if (v < stat.min) stat.min = v
        if (v > stat.max) stat.max = v
      }
    }
    for (const slotKey of allArtifactSlotKeys) {
      const slot = slots.get(slotKey)
      if (!slot) continue
      for (const [key, { min, max, count }] of Object.entries(slot.stats)) {
        const total = (ranges[key] ??= { min: 0, max: 0 })
        total.min += count < slot.count ? Math.min(0, min) : min
        total.max += count < slot.count ? Math.max(0, max) : max
      }
    }
    poolRanges.set(arts, ranges)
    return ranges
  }
  const rangeEvaluators = new WeakMap<
    OptNode,
    ReturnType<typeof nodeRangeEvaluator>
  >()
  /**
   * Minimums against the pieces of `arts`: the most each can reach (at most: every stat at its best
   * in each slot at once, as one formula of them), and whether every one can reach what it needs.
   * One that cannot is out of reach for any build of them: there is nothing to search.
   */
  const ceilingsIn = (
    constraints: readonly { value: OptNode; min: number }[],
    arts: readonly ICachedArtifact[]
  ) => {
    if (!constraints.length) return { most: [], reachable: true }
    const reads = rangeOf(arts)
    const most = constraints.map(({ value }) => {
      let evaluate = rangeEvaluators.get(value)
      if (!evaluate)
        rangeEvaluators.set(value, (evaluate = nodeRangeEvaluator([value])))
      return evaluate(reads)[0].max
    })
    return {
      most,
      reachable: constraints.every(
        ({ min }, j) => !(most[j] < min - Math.abs(min) * MIN_GAIN)
      ),
    }
  }
  /** Per member, its minimums at its last step: for each, the weapon that got closest to it */
  const minimumNotes = new Map<CharacterKey, Map<string, TeamOptShortfall>>()
  /** `notes` with `constraints`' ceilings (`most`) where they come closer to what they need */
  const noteMinimums = (
    notes: Map<string, TeamOptShortfall>,
    constraints: readonly { min: number; path?: string[] }[],
    most: readonly number[]
  ) =>
    constraints.forEach(({ min, path }, j) => {
      if (!path) return
      const key = path.join('.')
      const was = notes.get(key)
      if (!was || most[j] - min > was.value - was.min)
        notes.set(key, { path, min, value: most[j] })
    })
  /** Whether the team's energy weapons may lower `characterKey`'s Energy Recharge minimum */
  const erMayDrop = (characterKey: CharacterKey) =>
    teamOpt.energySource === 'calculator' ||
    Object.values(teamOpt.weaponEnergy).some(
      (byMember) => (byMember?.[characterKey] ?? 0) > 0
    )
  /**
   * A member's minimums with `weapon` (else its own), compiled alone: no damage, a fraction of a
   * problem's work
   */
  const minimumsIn = (
    s: TeamState,
    characterKey: CharacterKey,
    weapon?: ICachedWeapon
  ) => {
    const weapons = weaponsIn(s, characterKey, weapon)
    const nodes = teamRotationNodes(database, teamId, gender, {
      dyn: characterKey,
      arts: fixedArtsIn(s, characterKey),
      attacks: {},
      mainStatAssumptionLevel,
      statFilters: requirementsFor(weapons).filters,
      weapons,
      onField: teamOpt.onField,
      bonusStats,
      ownBonusStats,
    })
    return (nodes?.constraints ?? [])
      .filter(
        (c) => c.characterKey === characterKey && c.value.operation !== 'const'
      )
      .map(({ value, min, path }) => ({ value, min, path }))
  }
  const isFull = (s: TeamState, characterKey: CharacterKey) =>
    allArtifactSlotKeys.every((slotKey) => s.builds[characterKey]?.[slotKey])
  /** The member's build in `s`, in slot order */
  const slotsIn = (s: TeamState, characterKey: CharacterKey) =>
    allArtifactSlotKeys.map((slotKey) => {
      const id = s.builds[characterKey]?.[slotKey]
      return id ? database.arts.get(id) : undefined
    })
  const prefilterProblem = (
    characterKey: CharacterKey,
    pool: readonly ICachedArtifact[],
    { objective, constraints }: Problem
  ): PrefilterProblem => ({
    arts: pool,
    objective,
    constraints,
    values: (art) => teamOptArtValues(art, mainStatAssumptionLevel),
    allowed: (build) =>
      meetsSetRules(build, optConfigs[characterKey]?.artSetExclusion),
  })
  /**
   * The best a climb (`climbsFrom`) reaches from the member's build in `s` and from each of `starts`
   * (a build in slot order); not `feasible` when none meets the requirements
   */
  const climbIn = async (
    s: TeamState,
    characterKey: CharacterKey,
    pool: readonly ICachedArtifact[],
    problem: Problem,
    starts: readonly (ICachedArtifact | undefined)[][] = []
  ) => {
    const climbed = await climbsFrom(
      prefilterProblem(characterKey, pool, problem),
      [slotsIn(s, characterKey), ...starts]
    )
    return climbed.reduce((a, b) =>
      b.feasible && (!a.feasible || b.value > a.value) ? b : a
    )
  }
  /**
   * What `member` is worth to the team in `s` with `weapon` by a climb from its build, plus what
   * each of `lowered` (teammates whose Energy Recharge requirement the weapon lowers) gains by a
   * climb from its own. `Infinity` when a climb meets no requirement: no estimate.
   */
  const estimateIn = async (
    s: TeamState,
    member: TeamOptMember,
    weapon: ICachedWeapon,
    problem: Problem,
    pool: readonly ICachedArtifact[],
    lowered: readonly TeamOptMember[],
    starts: readonly (ICachedArtifact | undefined)[][]
  ) => {
    const own = await climbIn(s, member.characterKey, pool, problem, starts)
    if (!own.feasible) return Number.POSITIVE_INFINITY
    let estimate = own.value
    if (!lowered.length) return estimate
    const next = copyState(s)
    assign(next, member, undefined, weapon.id)
    for (const other of lowered) {
      const ck = other.characterKey
      const optConfig = optConfigs[ck]
      const theirs = problemIn(next, ck)
      if (!optConfig || !theirs) return Number.POSITIVE_INFINITY
      const taken = new Set(
        members
          .filter((m) => m.characterKey !== ck)
          .flatMap((m) => Object.values(next.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      const climbed = await climbIn(
        next,
        ck,
        teamOptPool(allArts, other, optConfig, teamOpt, teamLocations, taken),
        theirs
      )
      if (!climbed.feasible) return Number.POSITIVE_INFINITY
      estimate += Math.max(0, climbed.value - currentIn(next, ck, theirs).value)
    }
    return estimate
  }
  /**
   * Gives `member` a build and/or a weapon in `s`. A piece it takes from another member is
   * swapped, as equipping does: that member gets this one's previous piece of the slot (if it may
   * use it), so that a member whose artifacts barely matter keeps a full build and changes
   * little. The same for the weapon (a member holding it wields the same type).
   */
  const assign = (
    s: TeamState,
    member: TeamOptMember,
    artifactIds: string[] | undefined,
    weaponId?: string
  ) => {
    const { characterKey } = member
    if (artifactIds) {
      const previous: Partial<Record<ArtifactSlotKey, string>> =
        s.builds[characterKey] ?? {}
      const build = bySlot(database, artifactIds)
      s.builds[characterKey] = build
      for (const other of members) {
        const otherBuild = s.builds[other.characterKey]
        if (other.characterKey === characterKey || !otherBuild) continue
        for (const slotKey of allArtifactSlotKeys) {
          const id = otherBuild[slotKey]
          if (!id || build[slotKey] !== id) continue
          const swap =
            previous[slotKey] && database.arts.get(previous[slotKey]!)
          const otherConfig = optConfigs[other.characterKey]
          otherBuild[slotKey] =
            swap &&
            otherConfig &&
            teamOptPool(
              [swap],
              other,
              otherConfig,
              teamOpt,
              teamLocations,
              new Set()
            ).length
              ? swap.id
              : undefined
        }
      }
    }
    const currentWeaponId = s.weaponIds[characterKey] ?? member.weaponId
    if (weaponId && weaponId !== currentWeaponId) {
      if (!teamOpt.shareWeapons)
        for (const other of members)
          if (
            other.characterKey !== characterKey &&
            s.weaponIds[other.characterKey] === weaponId
          )
            s.weaponIds[other.characterKey] = currentWeaponId
      s.weaponIds[characterKey] = weaponId
    }
  }
  /**
   * Re-optimizes `group` in `s` (artifacts only), in the order members are optimized: like in a
   * first round, each one may take pieces from the members after it, and from `takeable`'s
   * (swapped). `undefined` if one of them can no longer meet its requirements (and could before:
   * not in `unmetBefore`).
   */
  const reoptimizeIn = async (
    s: TeamState,
    group: TeamOptMember[],
    takeable: readonly TeamOptMember[],
    unmetBefore: ReadonlySet<CharacterKey>,
    report: (member: TeamOptMember) => void | Promise<void>,
    background = false
  ) => {
    for (const [j, member] of group.entries()) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig) continue
      if (isCancelled()) throw new TeamOptCancelled()
      await report(member)
      if (isCancelled()) throw new TeamOptCancelled()
      const problem = problemIn(s, characterKey)
      if (!problem) return undefined
      const pair = s.lockedPairs?.[characterKey]
      const constraints = pair
        ? [
            ...problem.constraints,
            ...pair.map((key) => ({ value: dynRead(key), min: 2 })),
          ]
        : problem.constraints
      const current = currentIn(s, characterKey, {
        objective: problem.objective,
        constraints,
      })
      const full = isFull(s, characterKey)
      const beat = beatOf(
        current.ok && full ? current.value : Number.NEGATIVE_INFINITY
      )
      const open = [
        ...takeable,
        ...group.slice(j + 1).filter((m) => !s.lockedPairs?.[m.characterKey]),
      ]
      const taken = new Set(
        members
          .filter((m) => m.characterKey !== characterKey && !open.includes(m))
          .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      const input = {
        characterKey,
        background,
        arts: teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          taken
        ),
        objective: problem.objective,
        constraints: Number.isFinite(beat)
          ? [...constraints, { value: problem.objective, min: beat }]
          : constraints,
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      }
      // (a minimum none of these pieces can reach: nothing to search)
      const result = ceilingsIn(constraints, input.arts).reachable
        ? await solve(input)
        : undefined
      if (isCancelled()) throw new TeamOptCancelled()
      if (result && result.value >= beat) assign(s, member, result.artifactIds)
      else if (!current.ok && !unmetBefore.has(characterKey)) return undefined
    }
    return s
  }

  /**
   * A member's problem in `s` (with `weapon`, else its own), compiled: the team's damage and
   * whether the member's constraints are met, for any build of it (the others fixed)
   */
  const compileIn = (
    s: TeamState,
    characterKey: CharacterKey,
    weapon?: ICachedWeapon
  ) => {
    const problem = problemIn(s, characterKey, weapon)
    if (!problem) return undefined
    const compute = precompute(
      [problem.objective, ...problem.constraints.map(({ value }) => value)],
      {},
      (r) => r.path[1],
      allArtifactSlotKeys.length
    )
    return (build: Partial<Record<ArtifactSlotKey, string | undefined>>) => {
      const [value, ...values] = compute(
        allArtifactSlotKeys.map((slotKey) => {
          const id = build[slotKey]
          const art = id ? database.arts.get(id) : undefined
          return {
            values: art ? teamOptArtValues(art, mainStatAssumptionLevel) : {},
          }
        }) as never
      )
      return {
        value,
        ok: problem.constraints.every(({ min }, j) => values[j] >= min),
      }
    }
  }
  /**
   * Whether `after` leaves a requirement further from what it needs than `before`: one that was met
   * is not, or one that was not (no build of its member meets it: it has the closest) drops further
   */
  const worsened = (before: TeamOptEvaluation, after: TeamOptEvaluation) =>
    members.some(({ characterKey }) => {
      const unmetAfter = after.unmet[characterKey] ?? []
      const unmetBefore = before.unmet[characterKey] ?? []
      return unmetAfter.some((index, j) => {
        const at = unmetBefore.indexOf(index)
        if (at < 0) return true
        const was = before.shortfalls?.[characterKey]?.[at]
        const now = after.shortfalls?.[characterKey]?.[j]
        return (
          !!was &&
          !!now &&
          now.min - now.value >
            was.min - was.value + Math.abs(was.min) * MIN_GAIN
        )
      })
    })
  const mayUse = (member: TeamOptMember, art: ICachedArtifact) => {
    const optConfig = optConfigs[member.characterKey]
    return (
      !!optConfig &&
      !!teamOptPool([art], member, optConfig, teamOpt, teamLocations, new Set())
        .length
    )
  }
  /** The optimized members whose build in `s` breaks their set rules */
  const outsideSetRules = (s: TeamState) =>
    order.filter(
      ({ characterKey }) =>
        !keepsSetRules(characterKey, artsIn(s, characterKey))
    )
  /** The optimized members whose build in `s` misses one of their minimums */
  const belowMinimumsIn = (s: TeamState) => {
    const unmet = evaluateIn(s)?.unmet ?? {}
    return order.filter(({ characterKey }) => unmet[characterKey]?.length)
  }
  /**
   * Set rules and minimums come before damage. A member left outside its set rules (no build of the
   * free pieces keeps to them, say another member holds the only pieces of its set), or below its
   * minimums (another member holds the pieces that reach them), takes, among everything but the
   * kept members' pieces, its best build that keeps to them; the others get its previous pieces, as
   * equipping does, and settle again in the next round. A repair stands when no other member's set
   * rules break, so each one leaves fewer members outside them (and, for minimums, no more outside
   * their set rules).
   */
  const repairIn = async (
    s: TeamState,
    round: number,
    stepExtra?: Pick<TeamOptStep, 'setSwap'>
  ) => {
    let repaired = false
    const kept = new Set<string>(
      members
        .filter((m) => !order.includes(m))
        .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )
    for (const [i, member] of order.entries()) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig) continue
      const outside = !keepsSetRules(characterKey, artsIn(s, characterKey))
      if (!outside && !belowMinimumsIn(s).includes(member)) continue
      if (isCancelled()) throw new TeamOptCancelled()
      await onStep?.({
        round,
        maxRounds: Math.max(maxRounds, round),
        step: i + 1,
        steps: order.length,
        characterKey,
        exchange: true,
        ...stepExtra,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      const problem = problemIn(s, characterKey)
      if (!problem) continue
      const input = {
        characterKey,
        arts: teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          kept
        ),
        objective: problem.objective,
        constraints: problem.constraints,
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      }
      // its minimums too if a build reaches them (none of these pieces can: nothing to search),
      // else its set rules alone (the run then stops below its minimums)
      const reaches = ceilingsIn(problem.constraints, input.arts).reachable
      const result =
        (reaches ? await solve(input) : undefined) ??
        (outside ? await solve({ ...input, constraints: [] }) : undefined)
      if (isCancelled()) throw new TeamOptCancelled()
      if (!result) continue
      const next = copyState(s)
      assign(next, member, result.artifactIds)
      if (breaksSetRules(s, next)) continue
      if (
        outside
          ? outsideSetRules(next).length >= outsideSetRules(s).length
          : outsideSetRules(next).length > outsideSetRules(s).length ||
            belowMinimumsIn(next).length >= belowMinimumsIn(s).length
      )
        continue
      s.builds = next.builds
      s.weaponIds = next.weaponIds
      repaired = true
    }
    return repaired
  }
  /**
   * Exchanges a member's own step cannot make, as it does not take what a settled member holds:
   * a member re-optimized with the others' pieces too (they get its previous ones, as equipping
   * does), then two members swapping the pieces (or weapons) of a slot. Each is kept only if the
   * team's damage grows, and no requirement that was met is broken.
   */
  const exchangeIn = async (
    s: TeamState,
    round: number,
    stepExtra?: Pick<TeamOptStep, 'setSwap'>
  ) => {
    let current = evaluateIn(s)
    if (!current) return false
    let improved = false
    const accept = (next: TeamState) => {
      const evaluation = evaluateIn(next)
      if (
        !evaluation ||
        !(evaluation.total >= beatOf(current!.total)) ||
        worsened(current!, evaluation) ||
        breaksSetRules(s, next)
      )
        return false
      s.builds = next.builds
      s.weaponIds = next.weaponIds
      current = evaluation
      improved = true
      return true
    }
    // Takes: a member's best build among everything but the kept members' pieces
    const kept = new Set<string>(
      members
        .filter((m) => !order.includes(m))
        .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )
    for (const [i, member] of order.entries()) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig || !isFull(s, characterKey)) continue
      if (isCancelled()) throw new TeamOptCancelled()
      await onStep?.({
        round,
        maxRounds: Math.max(maxRounds, round),
        step: i + 1,
        steps: order.length,
        characterKey,
        exchange: true,
        ...stepExtra,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      const problem = problemIn(s, characterKey)
      if (!problem) continue
      const own = currentIn(s, characterKey, problem)
      if (!own.ok) continue
      const others = new Set<string>(
        order
          .filter((m) => m !== member)
          .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      const result = await solve({
        characterKey,
        arts: teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          kept
        ),
        objective: problem.objective,
        constraints: [
          ...problem.constraints,
          { value: problem.objective, min: beatOf(own.value) },
        ],
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      // (a build of free pieces only: its own step would have found it)
      if (!result?.artifactIds.some((id) => others.has(id))) continue
      const next = copyState(s)
      assign(next, member, result.artifactIds)
      accept(next)
    }
    // Swaps: two members trade the pieces of a slot, or their weapons
    for (let pass = 0; pass < 3; pass++) {
      let swapped = false
      const fns = new Map<CharacterKey, ReturnType<typeof compileIn>>()
      const baselines = new Map<CharacterKey, { value: number; ok: boolean }>()
      // (every member's: a swap changes what the others' builds are worth to the team too)
      const recompile = async () => {
        baselines.clear()
        for (const m of order) {
          await yieldBetweenSteps()
          fns.set(m.characterKey, compileIn(s, m.characterKey))
        }
      }
      await recompile()
      const gain = (
        member: TeamOptMember,
        slotKey: ArtifactSlotKey,
        id: string
      ) => {
        const fn = fns.get(member.characterKey)
        const build = s.builds[member.characterKey]
        if (!fn || !build) return Number.NEGATIVE_INFINITY
        const now = baselines.get(member.characterKey) ?? fn(build)
        baselines.set(member.characterKey, now)
        const then = fn({ ...build, [slotKey]: id })
        return now.ok && !then.ok
          ? Number.NEGATIVE_INFINITY
          : then.value - now.value
      }
      for (const slotKey of allArtifactSlotKeys)
        for (const [i, a] of order.entries())
          for (const b of order.slice(i + 1)) {
            const idA = s.builds[a.characterKey]?.[slotKey]
            const idB = s.builds[b.characterKey]?.[slotKey]
            if (!idA || !idB || idA === idB) continue
            const artA = database.arts.get(idA)
            const artB = database.arts.get(idB)
            if (!artA || !artB || !mayUse(a, artB) || !mayUse(b, artA)) continue
            // estimated with each member's compiled problem, then checked with the whole team
            if (!(gain(a, slotKey, idB) + gain(b, slotKey, idA) > 0)) continue
            const next = copyState(s)
            next.builds[a.characterKey]![slotKey] = idB
            next.builds[b.characterKey]![slotKey] = idA
            if (accept(next)) {
              swapped = true
              await recompile()
            }
          }
      // (shared: a member takes another's weapon in its own step, and keeps its own too)
      if (teamOpt.optimizeWeapons && !teamOpt.shareWeapons) {
        for (const [i, a] of order.entries())
          for (const b of order.slice(i + 1)) {
            const weaponA = database.weapons.get(
              s.weaponIds[a.characterKey] ?? ''
            )
            const weaponB = database.weapons.get(
              s.weaponIds[b.characterKey] ?? ''
            )
            if (!weaponA || !weaponB || weaponA.id === weaponB.id) continue
            if (
              isWeaponExcludedFor(a.characterKey, weaponB, teamOpt) ||
              isWeaponExcludedFor(b.characterKey, weaponA, teamOpt)
            )
              continue
            if (
              !canWield(a.characterKey, weaponB) ||
              !canWield(b.characterKey, weaponA)
            )
              continue
            const buildA = s.builds[a.characterKey] ?? {}
            const nowA =
              baselines.get(a.characterKey) ?? fns.get(a.characterKey)?.(buildA)
            await yieldBetweenSteps()
            // (a's problem with b's weapon is the team with both swapped: its damage, b's too)
            const thenA = compileIn(s, a.characterKey, weaponB)?.(buildA)
            if (!nowA || !thenA || thenA.value - nowA.value <= 0) continue
            const next = copyState(s)
            next.weaponIds[a.characterKey] = weaponB.id
            next.weaponIds[b.characterKey] = weaponA.id
            if (accept(next)) {
              swapped = true
              await recompile()
            }
          }
      }
      if (!swapped) break
    }
    return improved
  }

  return {
    assign,
    belowMinimumsIn,
    ceilingsIn,
    compileIn,
    erMayDrop,
    estimateIn,
    exchangeIn,
    isFull,
    mayUse,
    minimumNotes,
    minimumsIn,
    noteMinimums,
    outsideSetRules,
    prefilterProblem,
    reoptimizeIn,
    repairIn,
    worsened,
  }
}

export type TeamSteps = ReturnType<typeof createTeamSteps>
