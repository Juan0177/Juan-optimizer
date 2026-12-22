import { notEmpty } from '@genshin-optimizer/common/util'
import { artifactData } from '@genshin-optimizer/engine/formulas'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { fourPieceSet, wearableSets, withOnlySet } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { copyState, teamOptPool } from './teamState'

/** A swap this close below the team (a share of its damage) is worth the rounds again */
const STARTS_WITHIN = 0.03
/** At most this many swaps run the rounds again: in a Full search or on drafts, and in a Quick one */
const MAX_STARTS = 2
const MAX_STARTS_QUICK = 1

/**
 * Set swaps: one member takes the 4-piece set another wears, then the other searches
 * again around it. A member's own step sees a team buff the other's set gives as already there (ToM
 * on one, a personal set on the other), so neither moves alone; and the swap pays only once the
 * others' builds and weapons follow, so it is a start for the rounds, not a result. A Quick search
 * without drafts tries only the sets with a team buff: a personal set's hand-over is found by the
 * members' steps.
 */
export function createSetSwapStarts(
  setup: TeamSetup,
  {
    assign,
    isFull,
    isCancelled,
    maxRounds,
    onStep,
    parallelWeaponSolves,
    teamOpt,
  }: {
    assign: (s: TeamState, member: TeamOptMember, artifactIds: string[]) => void
    isFull: (s: TeamState, characterKey: CharacterKey) => boolean
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    maxRounds: NonNullable<OptimizeTeamRequest['maxRounds']>
    onStep: OptimizeTeamRequest['onStep']
    parallelWeaponSolves: NonNullable<
      OptimizeTeamRequest['parallelWeaponSolves']
    >
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  const {
    allArts,
    artsIn,
    evaluateIn,
    isDrafting,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    solve,
    teamLocations,
  } = setup
  const thorough = () => !!teamOpt.fullSearch || isDrafting()
  /** The swaps from `s` worth the rounds again, best first */
  return async (s: TeamState, round: number): Promise<TeamState[]> => {
    const now = evaluateIn(s)?.total
    if (now === undefined) return []
    // (the kept members' pieces stay theirs)
    const kept = new Set<string>(
      members
        .filter((m) => !order.includes(m))
        .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )
    const setSig = (st: TeamState) =>
      order.map((m) => fourPieceSet(artsIn(st, m.characterKey)) ?? '').join('|')
    const baseSig = setSig(s)
    /** The team once `a` wears `setB` and `b` has searched again around it */
    const probe = async (
      step: number,
      a: TeamOptMember,
      b: TeamOptMember
    ): Promise<{ state: TeamState; total: number } | undefined> => {
      const setB = fourPieceSet(artsIn(s, b.characterKey))
      const optA = optConfigs[a.characterKey]
      const optB = optConfigs[b.characterKey]
      if (
        !setB ||
        (!thorough() && !artifactData(setB as ArtifactSetKey)?.teamBuff) ||
        !optA ||
        !optB ||
        setB === fourPieceSet(artsIn(s, a.characterKey)) ||
        !isFull(s, a.characterKey) ||
        !isFull(s, b.characterKey)
      )
        return undefined
      const arts = teamOptPool(allArts, a, optA, teamOpt, teamLocations, kept)
      const problem = problemIn(s, a.characterKey)
      if (!problem || !wearableSets(arts, optA.artSetExclusion).includes(setB))
        return undefined
      if (isCancelled()) throw new TeamOptCancelled()
      await onStep?.({
        round,
        maxRounds: Math.max(maxRounds, round),
        step,
        steps: order.length,
        characterKey: a.characterKey,
        setSwap: true,
      })
      const taken = await solve({
        characterKey: a.characterKey,
        arts,
        objective: problem.objective,
        constraints: problem.constraints,
        exclusion: withOnlySet(optA.artSetExclusion, setB, arts),
        mainStatAssumptionLevel,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      if (!taken) return undefined
      const next = copyState(s)
      assign(next, a, taken.artifactIds)
      const problemB = problemIn(next, b.characterKey)
      if (!problemB) return undefined
      // b's own step around it: its best of the pieces nobody else holds
      const held = new Set([
        ...kept,
        ...order
          .filter((m) => m !== b)
          .flatMap((m) => Object.values(next.builds[m.characterKey] ?? {}))
          .filter(notEmpty),
      ])
      const again = await solve({
        characterKey: b.characterKey,
        arts: teamOptPool(allArts, b, optB, teamOpt, teamLocations, held),
        objective: problemB.objective,
        constraints: problemB.constraints,
        exclusion: optB.artSetExclusion,
        mainStatAssumptionLevel,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      if (!again) return undefined
      assign(next, b, again.artifactIds)
      const total = evaluateIn(next)?.total
      return total === undefined ? undefined : { state: next, total }
    }
    const pairs = order.flatMap((a, i) =>
      order.filter((b) => b !== a).map((b) => [i + 1, a, b] as const)
    )
    const bySig = new Map<string, { state: TeamState; total: number }>()
    const parallel =
      optimizerGpuSupported() && !isDrafting() ? parallelWeaponSolves : 1
    // (kept in the pairs' order, whichever is found first: a tie goes the same way every run)
    const found: Awaited<ReturnType<typeof probe>>[] = pairs.map(
      () => undefined
    )
    let next = 0
    const work = async () => {
      while (next < pairs.length) {
        const i = next++
        found[i] = await probe(...pairs[i])
      }
    }
    await Promise.all(Array.from({ length: Math.max(1, parallel) }, work))
    for (const start of found) {
      if (!start || !(start.total >= now - Math.abs(now) * STARTS_WITHIN))
        continue
      const sig = setSig(start.state)
      if (sig === baseSig) continue
      const known = bySig.get(sig)
      if (!known || start.total > known.total) bySig.set(sig, start)
    }
    return [...bySig.values()]
      .sort((x, y) => y.total - x.total)
      .slice(0, thorough() ? MAX_STARTS : MAX_STARTS_QUICK)
      .map(({ state }) => state)
  }
}
