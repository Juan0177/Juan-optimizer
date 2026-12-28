import type { TeamOptTurn } from './solveTypes'

/** The first steps: the team's formulas and what its play answers to, then everyone's first options */
const FIRST = { setup: 0.1, lead: 0.19, others: 0.18 }
/** A later step's part of what is left then: how many more there are shows only once they are through */
const LATER = { setup: 0.2, options: 0.006, combination: 0.02, replay: 0.03 }
export type TogetherStep = keyof typeof LATER

/** How far everyone's gear is found together, each step given its share of the time runs take */
export function createTogetherProgress(members: number) {
  let progress = 0
  let covers = 0
  const firstOf = (step: TogetherStep, nth: number) =>
    step === 'setup'
      ? FIRST.setup
      : members === 1
        ? FIRST.lead + FIRST.others
        : nth
          ? FIRST.others / (members - 1)
          : FIRST.lead
  return {
    /** The next step starts; `nth`: the first setup's (0), or whose place it is in everyone's first options */
    next(step: TogetherStep, nth?: number) {
      progress += covers
      covers =
        nth === undefined ? (1 - progress) * LATER[step] : firstOf(step, nth)
    },
    /** This part of what was left of the step is through */
    go(part: number) {
      progress += covers * part
      covers *= 1 - part
    },
    now: (): NonNullable<TeamOptTurn['together']> => ({ progress, covers }),
  }
}
