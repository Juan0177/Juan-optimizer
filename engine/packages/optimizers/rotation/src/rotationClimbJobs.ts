import type { ClimbAnswer, ClimbTurn } from './rotationClimbSession'
import { ClimbSession } from './rotationClimbSession'
import type { FirstRotationJob } from './rotationFirstSession'
import { FirstRotationSession } from './rotationFirstSession'
import type { RotationSearchJob } from './rotationRules'

/**
 * What a climb is of: rotations, or the first round of one. `goesOn`: it starts from what the
 * thread's climb over rotations before it found out, with other builds
 */
export type ClimbJob =
  | { rotations: RotationSearchJob; goesOn?: boolean }
  | { first: FirstRotationJob }

/** Climbs played side by side, turn by turn, wherever they run (`rotationClimbHost`, its worker) */
export class ClimbSessions {
  private readonly sessions = new Map<
    number,
    ClimbSession | FirstRotationSession
  >()
  /** The last climb over rotations */
  private last?: ClimbSession

  start(id: number, job: ClimbJob, line: number) {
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
