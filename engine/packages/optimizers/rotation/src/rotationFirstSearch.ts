import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { RotationCandidate, RotationScore } from './rotationCandidate'
import type { ClimbThread } from './rotationClimbHost'
import type { OpenerPlay } from './rotationFirst'
import { plainOpener } from './rotationFirst'
import type { FirstRotationJob } from './rotationFirstSession'
import type { ClimbOptions } from './rotationSearch'
import { playsOut, runClimb } from './rotationSearch'
import type { RotationSearchPlayer } from './rotationSearchPool'

/** First rotations tried: from no Energy, counted with the others, and where only a setup helps */
const EMPTY_PLAYS = 300
const COUNTED_PLAYS = 140
const SETUP_PLAYS = 40
/** The rotations a fight's beginning is judged by, the first one counted */
const BEGINNING = 2

/** A rotation's first round, as a search found it */
export interface FirstRotation {
  /** Undefined: the rotation needs none */
  opener?: OpenerPlay
  /** The rotation's play with it */
  best?: RotationCandidate
  played: number
}

/**
 * The first round a rotation begins best with, on the builds of `player`: a Skill set up before
 * it, a round without the Bursts that have no Energy yet, one of its own; by the DPS its rotations
 * have with it, less what it asks its player to learn (`learningCost`). With no Energy at the start
 * of rotations counted at their pace, how the fight's first `BEGINNING` ones go counts too, for
 * their share of a fight of `fightSeconds`.
 */
export async function searchFirstRotation({
  job,
  player,
  thread,
  fightSeconds,
  objective = (score) => score.dps,
  plays,
  onTrying,
  ...options
}: Omit<ClimbOptions, 'onProgress'> & {
  job: FirstRotationJob
  player: Pick<RotationSearchPlayer, 'play' | 'threads'>
  thread: ClimbThread
  fightSeconds: number
  objective?: (score: RotationScore) => number | undefined
  /** The one just played, now and then */
  onTrying?: (opener: string) => void
}): Promise<FirstRotation> {
  const { text, start, members } = job
  const { counted, zeroEnergy } = start
  const begins = zeroEnergy && !counted
  const play = async (
    opener: string,
    swapOffset: number
  ): Promise<RotationScore | undefined> => {
    const at = { text, swapOffset, samples: 1 }
    const [score, begun] = await Promise.all([
      player.play({ ...at, opener: { text: opener, counted } }),
      begins
        ? player.play({
            ...at,
            opener: { text: opener, counted: true },
            rotations: BEGINNING,
            // (only what it deals: the pace's play tells the Energy it needs)
            least: Number.POSITIVE_INFINITY,
          })
        : undefined,
    ])
    if (!score || !(score.dps > 0)) return undefined
    const worth = objective(score) ?? score.dps
    if (!begun) return { ...score, objective: worth }
    const share = Math.min(1, (BEGINNING * begun.time) / fightSeconds)
    return {
      ...score,
      objective: worth * (1 - share + (share * begun.dps) / score.dps),
    }
  }
  const result = await runClimb({
    ...options,
    plays:
      plays ??
      (zeroEnergy ? EMPTY_PLAYS : counted ? COUNTED_PLAYS : SETUP_PLAYS),
    climb: thread.start({ first: job }, playsOut(player)),
    line: () => playsOut(player),
    play: (asked) => play(asked.text, asked.swapOffset),
    onProgress:
      onTrying && (({ recent }) => recent[0] && onTrying(recent[0].text)),
  })
  const [best] = result.best
  const opener = best
    ? best.text
      ? { text: best.text, counted }
      : undefined
    : plainOpener(rotationWords(text, members), start)
  return { opener, ...(best && { best }), played: result.played }
}
