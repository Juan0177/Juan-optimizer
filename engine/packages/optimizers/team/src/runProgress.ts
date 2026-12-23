import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptStatus } from './runSolver'
import type { TeamOptStage, TeamOptStep, TeamOptTurn } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'

export type OnTurn = ((turn: TeamOptTurn) => void | Promise<void>) | undefined

const STAGES: readonly TeamOptStage[] = ['find', 'improve', 'swap', 'check']
/** Where each stage starts among a run's steps, then the end: as runs spend their time */
const STARTS = [0, 0.39, 0.63, 0.83, 0.98]
/** The part of a turn spent before the first of several weapons is searched (their formulas) */
const SETUP = 0.5

/** `drafted`: the rounds ran on drafts, so those after them only check the builds */
const stageOf = (turn: TeamOptTurn, drafted: boolean): TeamOptStage =>
  (drafted && !turn.draft) || turn.finalCheck || turn.alternatives
    ? 'check'
    : turn.exchange || (turn.setSwap && !turn.repair)
      ? 'swap'
      : turn.round > 1 || turn.repair
        ? 'improve'
        : 'find'

/**
 * How far a run is at each of its turns. How many of them it takes to settle is not known before
 * it does: past the members' first builds, each one covers a share of what is left of its stage.
 */
export function createRunProgress() {
  let stage = -1
  let last = ''
  let member: CharacterKey | undefined
  let done: CharacterKey[] = []
  let from = 0
  let share = 0
  return (
    turn: TeamOptTurn,
    drafted: boolean
  ): Pick<TeamOptStep, 'stage' | 'progress' | 'covers' | 'done'> => {
    const at = Math.max(stage, STAGES.indexOf(stageOf(turn, drafted)))
    const { characterKey, steps, weapon, weapons = 1 } = turn
    const key = JSON.stringify([
      turn.round,
      turn.step,
      turn.exchange,
      turn.repair,
      turn.setSwap,
      turn.finalCheck,
      turn.alternatives,
    ])
    if (at !== stage || key !== last) {
      if (at !== stage) {
        from = STARTS[at]
        done = []
      } else {
        from += share
        if (member && !done.includes(member)) done = [...done, member]
      }
      const left = STARTS[at + 1] - from
      share = at ? left / (steps + 1) : left / Math.max(1, steps - done.length)
      stage = at
      last = key
      member = characterKey
    }
    return {
      stage: STAGES[at],
      progress:
        from +
        share * (weapon ? SETUP + ((1 - SETUP) * (weapon - 1)) / weapons : 0),
      covers: share * (weapon ? (1 - SETUP) / weapons : SETUP),
      done,
    }
  }
}

/** What a run's start may fill of the progress line before its first step, and its pace (ms) */
const START_ROOM = 0.25
const START_PACE = 1500
/** What a search, or the time it takes, may fill of the rest of its step (another may follow it) */
const FILL = 0.8

/**
 * A run's progress from its start at `startTime` on: 0 to 1, never going back. Its steps share what
 * its start left of the line (it fills up to `startRoom`). Within a step it follows the search's
 * share of its combinations; without such a count, the time, at the pace of the run so far.
 */
export function createLiveProgress(startTime: number, startRoom = START_ROOM) {
  let shown = 0
  let begun = 0
  let last = ''
  let since = startTime
  let from = 0
  let searched: number | undefined
  let pace = 0
  return (
    {
      step,
      tested = 0,
      skipped = 0,
      total = 0,
      upper = 0,
    }: {
      step?: Pick<TeamOptStep, 'progress' | 'covers'> & { stage: string }
    } & Partial<Pick<TeamOptStatus, 'tested' | 'skipped' | 'total' | 'upper'>>,
    now = performance.now()
  ) => {
    if (!step) {
      shown = begun = startRoom * (1 - Math.exp((startTime - now) / START_PACE))
      return shown
    }
    const progress = begun + step.progress * (1 - begun)
    const covers = step.covers * (1 - begun)
    const count = Number.isFinite(total) ? total : upper
    const part = count > 0 ? Math.min(1, (tested + skipped) / count) : undefined
    const key = `${step.stage}:${step.progress}`
    if (
      key !== last ||
      (part === undefined) !== (searched === undefined) ||
      (part ?? 0) < (searched ?? 0)
    ) {
      if (key !== last)
        pace = Math.max(1, (now - startTime) / Math.max(0.1, progress))
      last = key
      since = now
      shown = from = Math.max(shown, progress)
    }
    searched = part
    const left = Math.max(0, progress + covers - from)
    const filled =
      part ?? 1 - Math.exp((since - now) / Math.max(1, covers * pace))
    shown = Math.max(shown, from + left * FILL * filled)
    return shown
  }
}

/** The run's best team so far, as its result would show it (none meets every requirement: none) */
export function createBestSoFar({
  artsIn,
  evaluateIn,
  keepsSetRules,
  order,
  shownIn,
  state,
  timeIn,
  worn,
}: Pick<
  TeamSetup,
  | 'artsIn'
  | 'evaluateIn'
  | 'keepsSetRules'
  | 'order'
  | 'shownIn'
  | 'state'
  | 'timeIn'
  | 'worn'
>) {
  /** Damage per second (over a rotation of no set length: its damage) */
  const rateIn = (s: TeamState, total: number) => total / (timeIn(s) || 1)
  let equipped: number | undefined
  let seen = ''
  let most = Number.NEGATIVE_INFINITY
  let best: TeamOptStep['best']
  return () => {
    if (equipped === undefined) {
      const before = evaluateIn(worn)
      equipped = before ? rateIn(worn, shownIn(worn, before).total) : 0
    }
    const key = JSON.stringify([state.builds, state.weaponIds])
    if (key === seen) return best
    seen = key
    const now = evaluateIn(state)
    if (
      !now ||
      now.total <= most ||
      order.some(
        ({ characterKey }) =>
          now.unmet[characterKey]?.length ||
          !keepsSetRules(characterKey, artsIn(state, characterKey))
      )
    )
      return best
    most = now.total
    const { total } = shownIn(state, now)
    best = {
      total,
      rotationTime: timeIn(state),
      gain: equipped > 0 ? rateIn(state, total) / equipped - 1 : 0,
    }
    return best
  }
}
