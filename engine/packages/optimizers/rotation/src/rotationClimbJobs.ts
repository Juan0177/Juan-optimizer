import { wordsRotationText } from '@genshin-optimizer/engine/sim'
import { withPaces } from './burstPaces'
import type { ClimbAnswer, ClimbTurn } from './rotationClimbSession'
import { ClimbSession } from './rotationClimbSession'
import type { FirstRotationJob } from './rotationFirstSession'
import { FirstRotationSession } from './rotationFirstSession'
import type { RotationSearchJob } from './rotationRules'
import { rotationParts, startRotations } from './rotationStarts'

/** A team whose likeliest rotations are asked for */
type LikelyJob = Pick<RotationSearchJob, 'members' | 'main' | 'bursts'>

/**
 * What a climb is of: rotations, or the first round of one. `goesOn`: it starts from what the
 * thread's climb over rotations before it found out, with other builds. `starts`: none, it only
 * gives out what one over rotations starts from with nothing written
 */
export type ClimbJob =
  | { rotations: RotationSearchJob; goesOn?: boolean }
  | { first: FirstRotationJob }
  | { starts: LikelyJob }

type Session = Pick<ClimbSession, 'turn'>

/** Gives out the likeliest `line` rotations to start from */
const startsOf = (
  { members, main, bursts = {} }: LikelyJob,
  line: number
): Session => ({
  turn: () => ({
    plays: startRotations(rotationParts(members, main))
      .slice(0, line)
      .map(([steps]) => ({
        text: wordsRotationText(withPaces(steps, bursts)),
        swapOffset: 0,
      })),
    values: [],
  }),
})

/** Climbs played side by side, turn by turn, wherever they run (`rotationClimbHost`, its worker) */
export class ClimbSessions {
  private readonly sessions = new Map<number, Session>()
  /** The last climb over rotations */
  private last?: ClimbSession

  start(id: number, job: ClimbJob, line: number) {
    if ('starts' in job) {
      this.sessions.set(id, startsOf(job.starts, line))
      return
    }
    if ('first' in job) {
      this.sessions.set(id, new FirstRotationSession(job.first, line))
      return
    }
    const learned = job.goesOn ? this.last?.learned() : undefined
    this.last = new ClimbSession(job.rotations, line, learned)
    this.sessions.set(id, this.last)
  }

  turn(id: number, turn: ClimbTurn): ClimbAnswer {
    return this.sessions.get(id)!.turn(turn)
  }

  end(id: number) {
    this.sessions.delete(id)
  }
}
