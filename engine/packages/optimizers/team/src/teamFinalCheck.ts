import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { yieldBetweenSteps } from './pageTurns'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import { beatOf, type TeamState, teamOptPool } from './teamState'
import type { TeamSteps } from './teamSteps'

const MAX_MOVES = 20
const PLAY_WITHIN = 0.03

export async function checkFreeArtifacts(
  setup: TeamSetup,
  { compileIn, worsened }: TeamSteps,
  teamOpt: TeamOpt,
  isCancelled: () => boolean
) {
  const {
    state,
    order,
    members,
    optConfigs,
    allArts,
    teamLocations,
    artsIn,
    keepsSetRules,
    settledIn,
    useContext,
    playKeyIn,
    weaponsIn,
  } = setup
  const weapons = weaponsIn(state)
  for (let moves = 0; ; moves++) {
    const base = settledIn(state)
    if (!base) return false
    useContext(state)
    const play = playKeyIn(weapons)
    let floor = beatOf(base.total)
    let best: TeamState | undefined
    for (const member of order) {
      const key = member.characterKey
      const config = optConfigs[key]
      const build = state.builds[key]
      if (!config || !build) continue
      const taken = new Set(
        members
          .filter((m) => m !== member)
          .flatMap((m) => Object.values(state.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      const pool = teamOptPool(
        allArts,
        member,
        config,
        teamOpt,
        teamLocations,
        taken
      )
      let compiled: ReturnType<typeof compileIn>
      for (const { slotKey, id } of pool) {
        if (id === build[slotKey]) continue
        await yieldBetweenSteps()
        if (isCancelled()) throw new TeamOptCancelled()
        const candidate = { ...build, [slotKey]: id }
        const next = { ...state, builds: { ...state.builds, [key]: candidate } }
        // A different play can gain even when the round's frozen damage goes down, by a little:
        // a kit that reads the team's stats plays every candidate's own rotation, seconds each.
        compiled ??= compileIn(state, key)
        const bar =
          playKeyIn(weapons, next) === play
            ? floor
            : floor - Math.abs(floor) * PLAY_WITHIN
        if (compiled && !(compiled(candidate).value > bar)) continue
        if (!keepsSetRules(key, artsIn(next, key))) continue
        const score = settledIn(next)
        if (
          !score ||
          !(score.total > floor) ||
          score.unmet[key]?.length ||
          worsened(base, score)
        )
          continue
        if (moves === MAX_MOVES) return true
        best = next
        floor = score.total
      }
    }
    if (!best) return false
    state.builds = best.builds
  }
}
