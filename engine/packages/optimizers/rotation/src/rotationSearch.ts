import type { RotationCandidate, RotationScore } from './rotationCandidate'
import type { ClimbPlay } from './rotationClimb'
import { startClimb } from './rotationClimbHost'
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
/** How often its best rotations are asked for (ms) */
const REPORTED_MS = 200

/**
 * Searches rotations for a team from the ones of `job`, until `deadline` (or `plays` of them): each
 * play goes to the change that promises most (`RotationClimb`), and is judged by its DPS with
 * builds that fund the Energy it needs. The best few are played at other swap times at the end, so
 * none wins by a frame.
 */
export async function searchRotations({
  job,
  player,
  deadline,
  plays = Number.POSITIVE_INFINITY,
  objective,
  onProgress,
  isCancelled = () => false,
}: {
  job: RotationSearchJob
  player: Pick<RotationSearchPlayer, 'play' | 'threads'>
  deadline: number
  plays?: number
  /** What a play is worth instead of its DPS (`fightObjective`); undefined: its DPS */
  objective?: (score: RotationScore) => number | undefined
  onProgress?: (progress: RotationSearchProgress) => void
  isCancelled?: () => boolean
}): Promise<RotationSearchResult> {
  const climb = startClimb(
    { ...job, objective: !!objective },
    player.threads() + AHEAD
  )
  interface Out {
    play: ClimbPlay
    done?: boolean
    score?: RotationScore
    got: Promise<void>
  }
  const out: Out[] = []
  const send = (play: ClimbPlay) => {
    const { text, swapOffset, least } = play
    const own: Out = {
      play,
      got: player
        .play({ text, swapOffset, least, samples: 1 })
        .then((score) => {
          own.done = true
          own.score = score && {
            ...score,
            ...(objective && !score.low && { objective: objective(score) }),
          }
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
      if (now > deadline || played >= plays) ended ??= 'time'
      const best = !!ended || now - reported >= REPORTED_MS
      if (best) reported = now
      const answer = await climb.turn({
        played: turn,
        last: !!ended,
        best,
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
      for (const play of answer.plays) send(play)
      onProgress?.({
        stage: ended ? 'check' : 'climb',
        played,
        top,
        recent,
      })
      if (!out.length) {
        if (ended) break
        ended = 'converged'
        turn = []
        continue
      }
      await out[0].got
      turn = []
      while (out[0]?.done) {
        const { play, score } = out.shift()!
        turn.push({ play, score })
        played++
      }
    }
  } finally {
    climb.release()
  }
  return { best: top, played, ended: isCancelled() ? 'cancelled' : ended! }
}
