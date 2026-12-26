import { ClimbSession } from './rotationClimbSession'
import type { FirstRotationJob } from './rotationFirstSession'
import { FirstRotationSession } from './rotationFirstSession'
import type { RotationSearchJob } from './rotationRules'

/** What a climb is of: rotations, or the first round of one */
export type ClimbJob =
  | { rotations: RotationSearchJob }
  | { first: FirstRotationJob }

/** A climb played turn by turn, wherever its thread runs (`rotationClimbHost` and its worker) */
export const climbSession = (job: ClimbJob, line: number) =>
  'first' in job
    ? new FirstRotationSession(job.first, line)
    : new ClimbSession(job.rotations, line)
