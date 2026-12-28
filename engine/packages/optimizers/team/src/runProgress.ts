import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptStatus } from './runSolver'
import type { TeamOptStage, TeamOptStep, TeamOptTurn } from './solveTypes'
import type { TeamSetup } from './teamSetup'

export type OnTurn = ((turn: TeamOptTurn) => void | Promise<void>) | undefined

const STAGES: readonly TeamOptStage[] = ['find', 'improve', 'swap', 'check']
/** Where each stage starts among a run's steps, then the end: as runs spend their time */
const STARTS = [0, 0.36, 0.47, 0.8, 0.98]
const CHECK_START = STARTS[STAGES.indexOf('check')]
/** What each turn takes of what is left while builds found together are checked */
const CHECK_TURN = 0.08
/** The part of a turn spent before the first of several weapons is searched (their formulas) */
const SETUP = 0.5

/** `isChecking`: everyone's gear was chosen together, and each build is checked now */
const stageOf = (turn: TeamOptTurn, isChecking: boolean): TeamOptStage =>
  isChecking || turn.finalCheck || turn.alternatives
    ? 'check'
    : turn.exchange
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
  let wasTogether = false
  return (
    turn: TeamOptTurn
  ): Pick<TeamOptStep, 'stage' | 'progress' | 'covers' | 'done'> => {
    const isChecking = wasTogether && !turn.together
    wasTogether ||= !!turn.together
    const at = Math.max(stage, STAGES.indexOf(stageOf(turn, isChecking)))
    const { characterKey, steps, weapon, weapons = 1 } = turn
    const key = JSON.stringify([
      turn.round,
      turn.step,
      turn.exchange,
      turn.repair,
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
      share = isChecking
        ? left * CHECK_TURN
        : left / (at ? steps + 1 : Math.max(1, steps - done.length))
      stage = at
      last = key
      member = characterKey
    }
    const { covers, progress } = turn.together
      ? {
          progress: CHECK_START * turn.together.progress,
          covers: CHECK_START * turn.together.covers,
        }
      : {
          progress:
            from +
            share *
              (weapon ? SETUP + ((1 - SETUP) * (weapon - 1)) / weapons : 0),
          covers: share * (weapon ? (1 - SETUP) / weapons : SETUP),
        }
    return { stage: STAGES[at], progress, covers, done }
  }
}

/** What a run's start may fill of the progress line before its first step, and its pace (ms) */
const START_ROOM = 0.25
const START_PACE = 1500
/** What a search, or the time it takes, may fill of the rest of its step (another may follow it) */
const FILL = 0.8
/** How soon the line is where the run is (ms) */
const CATCH_UP = 100
/** The least a run is taken to have lasted (ms), and to be through, when its length is told from it */
const LEAST_LASTED = START_PACE
const LEAST_THROUGH = 0.05

/**
 * A run's progress from its start at `startTime` on: 0 to 1, never going back or standing still. Its
 * steps share what its start left of the line (it fills up to `startRoom`). Within a step it follows
 * the search's share of its combinations; without such a count, the time, at the pace of the run so
 * far. Past what a step is taken for, it goes on ever slower.
 */
export function createLiveProgress(startTime: number, startRoom = START_ROOM) {
  /** How far the run is, and the line drawn */
  let through = 0
  let shown = 0
  let movedAt = startTime
  const move = (now: number) => {
    const passed = now - movedAt
    if (passed <= 0) return shown
    movedAt = now
    const behind = Math.max(0, through - shown)
    const left = 1 - through
    const length =
      Math.max(LEAST_LASTED, now - startTime) / Math.max(LEAST_THROUGH, through)
    // (past where the run is: slower by the fourth power of what is left over what there should be)
    const past = left / (1 - Math.max(shown, through))
    shown =
      1 -
      left / Math.cbrt(past ** 3 + (3 * passed) / (length * left)) -
      behind * Math.exp(-passed / CATCH_UP)
    return shown
  }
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
      through = begun =
        startRoom * (1 - Math.exp((startTime - now) / START_PACE))
      return move(now)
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
      through = from = Math.max(through, progress)
    }
    searched = part
    const left = Math.max(0, progress + covers - from)
    const filled =
      part ?? 1 - Math.exp((since - now) / Math.max(1, covers * pace))
    through = Math.max(through, from + left * FILL * filled)
    return move(now)
  }
}

/**
 * The run's best team so far, as its result would show it (none meets every requirement: none). A
 * team whose builds change the rotation counts once it was played with them: what another play
 * tells of it can be more than the run ends with.
 */
export function createBestSoFar({
  artsIn,
  evaluateIn,
  keepsSetRules,
  order,
  playedIn,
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
  | 'playedIn'
  | 'shownIn'
  | 'state'
  | 'timeIn'
  | 'worn'
>) {
  /** Damage per second (over a rotation of no set length: its damage) */
  const rateOf = (total: number, time: number | undefined) =>
    total / (time || 1)
  let equipped: number | undefined
  let seen = ''
  let most = Number.NEGATIVE_INFINITY
  let best: TeamOptStep['best']
  return () => {
    if (equipped === undefined) {
      const before = evaluateIn(worn)
      equipped = before ? rateOf(shownIn(worn, before).total, timeIn(worn)) : 0
    }
    const key = JSON.stringify([state.builds, state.weaponIds])
    if (key === seen) return best
    const now = playedIn(state)
    if (!now) return best
    seen = key
    if (
      now.total <= most ||
      order.some(
        ({ characterKey }) =>
          now.unmet[characterKey]?.length ||
          !keepsSetRules(characterKey, artsIn(state, characterKey))
      )
    )
      return best
    most = now.total
    const { total } = shownIn(state, now, state)
    const rotationTime = timeIn(state, state)
    best = {
      total,
      rotationTime,
      gain: equipped > 0 ? rateOf(total, rotationTime) / equipped - 1 : 0,
    }
    return best
  }
}
