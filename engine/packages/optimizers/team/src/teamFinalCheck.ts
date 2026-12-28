import { notEmpty } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { yieldBetweenSteps } from './pageTurns'
import { openIn } from './playLeans'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import { beatOf, type TeamState, teamOptPool } from './teamState'
import type { TeamSteps } from './teamSteps'

const MAX_MOVES = 20
/** What is told to do this much less may do more in its own play (`openIn`): so many are played */
const PLAY_WITHIN = 0.03
const PLAY_REPLAYS = 6

export async function checkFreeArtifacts(
  setup: TeamSetup,
  { compileIn, worsened }: TeamSteps,
  teamOpt: TeamOpt,
  isCancelled: () => boolean,
  onMember?: (index: number, characterKey: CharacterKey) => unknown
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
    samplesIn,
    settledIn,
    useContext,
    playKeyIn,
    weaponsIn,
  } = setup
  const weapons = weaponsIn(state)
  for (let moves = 0; ; moves++) {
    const base = settledIn(state)
    if (!base) return false
    // (a requirement still unmet: the rounds found no member's build that meets it, so no single
    // piece does, and the run has no result)
    if (order.some(({ characterKey }) => base.unmet[characterKey]?.length))
      return false
    useContext(state)
    const play = playKeyIn(weapons)
    let floor = beatOf(base.total)
    const near =
      floor - Math.abs(floor) * openIn(PLAY_WITHIN, samplesIn(weapons))
    let best: TeamState | undefined
    for (const [index, member] of order.entries()) {
      const key = member.characterKey
      const config = optConfigs[key]
      const build = state.builds[key]
      if (!config || !build) continue
      await onMember?.(index, key)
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
      /** Whether `next` beats the best so far: taken as the move's best */
      const beats = (next: TeamState) => {
        const score = settledIn(next)
        if (
          !score ||
          !(score.total > floor) ||
          score.unmet[key]?.length ||
          worsened(base, score)
        )
          return false
        best = next
        floor = score.total
        return true
      }
      let compiled: ReturnType<typeof compileIn>
      let worn: ReturnType<NonNullable<typeof compiled>> | undefined
      let compiledTried = false
      // A different play can gain even when the round's frozen damage goes down, by a little: a kit
      // that reads the team's stats plays every candidate's own rotation, seconds each, so only the
      // member's best few near the bar are played
      const ownPlays: { next: TeamState; value: number }[] = []
      for (const { slotKey, id } of pool) {
        if (id === build[slotKey]) continue
        await yieldBetweenSteps()
        if (isCancelled()) throw new TeamOptCancelled()
        const candidate = { ...build, [slotKey]: id }
        const next = { ...state, builds: { ...state.builds, [key]: candidate } }
        if (!keepsSetRules(key, artsIn(next, key))) continue
        if (!compiledTried) {
          compiledTried = true
          compiled = compileIn(state, key)
          worn = compiled?.(build)
        }
        const tried = compiled?.(candidate, worn)
        if (tried?.breaks) continue
        if (tried && !(tried.value > floor)) {
          if (tried.value > near && playKeyIn(weapons, next) !== play)
            ownPlays.push({ next, value: tried.value })
          continue
        }
        if (beats(next) && moves === MAX_MOVES) return true
      }
      ownPlays.sort((a, b) => b.value - a.value)
      for (const { next } of ownPlays.slice(0, PLAY_REPLAYS)) {
        await yieldBetweenSteps()
        if (isCancelled()) throw new TeamOptCancelled()
        if (beats(next) && moves === MAX_MOVES) return true
      }
    }
    if (!best) return false
    state.builds = best.builds
  }
}
