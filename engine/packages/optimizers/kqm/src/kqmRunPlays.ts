import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { teamBuildsId } from './kqmArtifacts'
import type { KqmRunProblems } from './kqmRunProblems'
import { playedKey } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmBuild } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/**
 * The rotation as the run's builds play it: played again when they change, in a worker ahead of
 * that while something else is worked on
 */
export function createKqmRunPlays(
  {
    calculator,
    calculatorFor,
    isRefit,
    played,
    replay,
    rotationTimeNow,
  }: KqmRunSettings,
  {
    builder,
    builds,
    conditionals,
    ruleConditionals,
    work,
    workFor,
    workKey,
  }: KqmRunProblems,
  {
    bare,
    lastRead,
    lastReplayed,
    ownPlays,
    playBuilds,
    setSearches,
  }: KqmRunSearches
) {
  let replayedFor: string | undefined
  /** The play that the next replay is likely to ask for */
  let ahead:
    | { gear: string; rules: unknown; play: ReturnType<typeof playBuilds> }
    | undefined
  const isAhead = (gear: string) =>
    ahead?.gear === gear && ahead.rules === conditionals.value
  /** The builds as they are now played, for a replay that comes if nothing else changes */
  const playAhead = () => {
    const gear = teamBuildsId(builds)
    if (!replay || !builder || gear === replayedFor || isAhead(gear)) return
    const state = { ...builds }
    const play = Promise.resolve(playBuilds(state, state))
    play.catch(() => undefined)
    ahead = { gear, rules: conditionals.value, play }
  }

  /**
   * The rotation played for `state` (with its weapons and sets when `withGear`): when it plays
   * differently from before, the run counts it from now on (its time, the ER calculator's targets
   * and the rule effects follow) and true is returned
   */
  const replayFor = async (state: Team, withGear: boolean) => {
    if (!replay) return false
    const replaying = withGear ? teamBuildsId(state) : ''
    if (withGear && replaying === replayedFor) return false
    replayedFor = replaying
    if (withGear) lastReplayed.value = { ...state }
    lastRead.value = { ...state }
    const next = await (withGear && isAhead(replaying)
      ? ahead!.play
      : playBuilds(state, withGear ? state : {}))
    if (!next) return false
    const changed =
      !played.value ||
      playedKey(next, isRefit) !== playedKey(played.value, isRefit)
    if (!changed) ownPlays.sameAs(played.value!, next)
    bare.value = !withGear
    played.value = next
    if (!changed) return false
    calculator.value = calculatorFor(
      played.value.energyRotationTime ?? rotationTimeNow()
    )
    conditionals.value = ruleConditionals()
    // (problems and searches were for the attacks before: a comparison takes its run's for
    // these, if any)
    work.value = workFor(workKey(played.value))
    setSearches.clear()
    return true
  }

  return { playAhead, replayFor }
}

export type KqmRunPlays = ReturnType<typeof createKqmRunPlays>
