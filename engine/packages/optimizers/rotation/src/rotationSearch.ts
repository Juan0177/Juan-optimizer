import type { RotationCandidate, RotationScore } from './rotationCandidate'
import type { ClimbPlay } from './rotationClimb'
import type { ClimbHost, ClimbThread } from './rotationClimbHost'
import { climbThread } from './rotationClimbHost'
import type { ClimbTurn } from './rotationClimbSession'
import type { RotationSearchJob } from './rotationRules'
import type { RotationSearchPlayer } from './rotationSearchPool'

/** A rotation just played, as a search shows it */
export interface TriedRotation {
  text: string
  /** What it is worth, in DPS; undefined: it can't be kept */
  estimate?: number
  /** Its play ended early, too far behind the best */
  low?: true
}

export interface RotationSearchProgress {
  /** Trying rotations, or playing the best ones at other swap times before it ends */
  stage: 'climb' | 'check'
  /** Rotations played so far */
  played: number
  /** The best rotations so far that builds can fund, best first */
  top: RotationCandidate[]
  /** The last rotations played, newest first (at most `RECENT_SHOWN`) */
  recent: TriedRotation[]
}

/** The rotations just played a search's progress lists */
export const RECENT_SHOWN = 5

export interface RotationSearchResult {
  /** The best rotations found, best first */
  best: RotationCandidate[]
  played: number
  /** Why it ended: nothing within reach promised more, or it was out of time */
  ended: 'converged' | 'time' | 'cancelled'
}

/** Plays out beyond those the threads are at, so none waits for the climb */
const AHEAD = 4
export const playsOut = (player: Pick<RotationSearchPlayer, 'threads'>) =>
  player.threads() + AHEAD
/** How often its best rotations are asked for (ms) */
const REPORTED_MS = 200

export interface ClimbOptions {
  /** When it stops trying more, looked at as it goes: a search beside it may move it */
  deadline: number | (() => number)
  plays?: number
  onProgress?: (progress: RotationSearchProgress) => void
  isCancelled?: () => boolean
}

/** Plays what a climb asks for, until nothing promises more or it is out of time */
export async function runClimb({
  climb,
  play,
  line,
  deadline,
  plays = Number.POSITIVE_INFINITY,
  onProgress,
  isCancelled = () => false,
}: ClimbOptions & {
  climb: ClimbHost
  play: (play: ClimbPlay) => Promise<RotationScore | undefined>
  /** How many plays to keep out at once now */
  line: () => number
}): Promise<RotationSearchResult> {
  interface Out {
    play: ClimbPlay
    done?: boolean
    score?: RotationScore
    got: Promise<void>
  }
  const until = typeof deadline === 'function' ? deadline : () => deadline
  let out: Out[] = []
  const send = (asked: ClimbPlay) => {
    const own: Out = {
      play: asked,
      got: play(asked).then((score) => {
        own.done = true
        own.score = score
      }),
    }
    out.push(own)
  }
  let played = 0
  let top: RotationCandidate[] = []
  let recent: TriedRotation[] = []
  let ended: RotationSearchResult['ended'] | undefined
  let reported = 0
  let turn: ClimbTurn['played'] = []
  try {
    while (!isCancelled()) {
      const now = Date.now()
      if (now > until() || played >= plays) ended ??= 'time'
      const best = !!ended || now - reported >= REPORTED_MS
      if (best) reported = now
      const answer = await climb.turn({
        played: turn,
        last: !!ended,
        best,
        line: line(),
      })
      if (answer.best) top = answer.best
      const tried = turn.flatMap(({ play, score }, i) =>
        play.check
          ? []
          : [
              {
                text: play.text,
                estimate: answer.values[i],
                ...(score?.low && { low: true as const }),
              },
            ]
      )
      recent = [...tried.reverse(), ...recent].slice(0, RECENT_SHOWN)
      for (const asked of answer.plays) send(asked)
      onProgress?.({ stage: ended ? 'check' : 'climb', played, top, recent })
      if (!out.length) {
        if (ended) break
        ended = 'converged'
        turn = []
        continue
      }
      // (as they come: one that takes long would hold up what the others are given next)
      await Promise.race(out.map(({ got }) => got))
      turn = out.flatMap(({ play, score, done }) =>
        done ? [{ play, score }] : []
      )
      out = out.filter(({ done }) => !done)
      played += turn.length
    }
  } finally {
    climb.release()
  }
  return { best: top, played, ended: isCancelled() ? 'cancelled' : ended! }
}

/**
 * Searches rotations for a team from the ones of `job`, until `deadline` (or `plays` of them): each
 * play goes to the change that promises most (`RotationClimb`), and is judged by its DPS with
 * builds that fund the Energy it needs. The best few are played at other swap times at the end, so
 * none wins by a frame. `goesOn`: from the search before it on the same `thread`, with other builds.
 */
export async function searchRotations({
  job,
  goesOn,
  player,
  objective,
  thread,
  ...options
}: ClimbOptions & {
  job: RotationSearchJob
  goesOn?: boolean
  player: Pick<RotationSearchPlayer, 'play' | 'threads'>
  /** What a play is worth instead of its DPS (`fightObjective`); undefined: its DPS */
  objective?: (score: RotationScore) => number | undefined
  /** Where it climbs (default: a thread of its own) */
  thread?: ClimbThread
}): Promise<RotationSearchResult> {
  const own = thread ?? climbThread()
  try {
    return await runClimb({
      ...options,
      climb: own.start(
        { rotations: { ...job, objective: !!objective }, goesOn },
        playsOut(player)
      ),
      line: () => playsOut(player),
      play: async ({ text, swapOffset, least }) => {
        const score = await player.play({
          text,
          swapOffset,
          least,
          samples: 1,
          likely: true,
        })
        return (
          score && {
            ...score,
            ...(objective && !score.low && { objective: objective(score) }),
          }
        )
      },
    })
  } finally {
    if (!thread) own.release()
  }
}
