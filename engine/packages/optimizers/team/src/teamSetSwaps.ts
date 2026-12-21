import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { fourPieceSet, wearableSets, withOnlySet } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { copyState, teamOptPool } from './teamState'

/** A swap this close below the team (a share of its damage) is worth the rounds again */
const STARTS_WITHIN = 0.03
/** At most this many swaps run the rounds again */
const MAX_STARTS = 2

/**
 * Set swaps: one member takes the 4-piece set another wears, then the other searches
 * again around it. A member's own step sees a team buff the other's set gives as already there (ToM
 * on one, a personal set on the other), so neither moves alone; and the swap pays only once the
 * others' builds and weapons follow, so it is a start for the rounds, not a result.
 */
export function createSetSwapStarts(
  setup: TeamSetup,
  {
    assign,
    isFull,
    isCancelled,
    maxRounds,
    onStep,
    teamOpt,
  }: {
    assign: (s: TeamState, member: TeamOptMember, artifactIds: string[]) => void
    isFull: (s: TeamState, characterKey: CharacterKey) => boolean
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    maxRounds: NonNullable<OptimizeTeamRequest['maxRounds']>
    onStep: OptimizeTeamRequest['onStep']
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  const {
    allArts,
    artsIn,
    evaluateIn,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    solve,
    teamLocations,
  } = setup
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
    const bySig = new Map<string, { state: TeamState; total: number }>()
    for (const [i, a] of order.entries())
      for (const b of order) {
        const setB = fourPieceSet(artsIn(s, b.characterKey))
        const optA = optConfigs[a.characterKey]
        const optB = optConfigs[b.characterKey]
        if (
          a === b ||
          !setB ||
          !optA ||
          !optB ||
          setB === fourPieceSet(artsIn(s, a.characterKey)) ||
          !isFull(s, a.characterKey) ||
          !isFull(s, b.characterKey)
        )
          continue
        const arts = teamOptPool(allArts, a, optA, teamOpt, teamLocations, kept)
        const problem = problemIn(s, a.characterKey)
        if (
          !problem ||
          !wearableSets(arts, optA.artSetExclusion).includes(setB)
        )
          continue
        if (isCancelled()) throw new TeamOptCancelled()
        await onStep?.({
          round,
          maxRounds: Math.max(maxRounds, round),
          step: i + 1,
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
        if (!taken) continue
        const next = copyState(s)
        assign(next, a, taken.artifactIds)
        const problemB = problemIn(next, b.characterKey)
        if (!problemB) continue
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
        if (!again) continue
        assign(next, b, again.artifactIds)
        const total = evaluateIn(next)?.total
        if (
          total !== undefined &&
          total >= now - Math.abs(now) * STARTS_WITHIN
        ) {
          const sig = setSig(next)
          if (sig !== baseSig) {
            const prev = bySig.get(sig)
            if (!prev || total > prev.total)
              bySig.set(sig, { state: next, total })
          }
        }
      }
    return [...bySig.values()]
      .sort((x, y) => y.total - x.total)
      .slice(0, MAX_STARTS)
      .map(({ state }) => state)
  }
}
